import type { AxiosInstance } from 'axios'
import { useSeqUi } from '#seq-ui/adapters'
import type {
  SeqapiV1AggregationTsDto, SeqapiV1AggregationTsQueryDto, SeqapiV1SearchResponseDto,
} from '#seq-ui/api/generated/seq-ui-server'

export const delayedStatuses = ['in_progress', 'done', 'canceled', 'error'] as const
export type DelayedStatus = typeof delayedStatuses[number]

// The generated async-search DTOs predate size, meta and separate time series.
export type StartRequest = {
  query: string
  from: string
  to: string
  retention: string
  size: number
  with_docs: boolean
  meta?: string
  histogram?: { interval?: string }
  aggregations?: (SeqapiV1AggregationTsQueryDto & { target_bucket_rate?: string })[]
}

type DelayedState = {
  status: DelayedStatus
  request: StartRequest
  started_at: string
  expires_at: string
  canceled_at?: string
  done_at?: string
  progress: number
  disk_usage: string
}

type ApiWarning = { code?: string; message?: string }
export type DelayedItem = DelayedState & { search_id: string; owner_name: string; error?: string }
export type DelayedList = { searches: DelayedItem[]; error?: ApiWarning }
export type DelayedResponse = Omit<SeqapiV1SearchResponseDto, 'error'> & {
  aggregations_ts?: SeqapiV1AggregationTsDto[]
  error?: ApiWarning
}
export type DelayedResult = DelayedState & { response?: DelayedResponse; meta?: string; error?: ApiWarning }

export type FetchRequest = { search_id: string; limit: number; offset: number; order: 'asc' | 'desc' }
export type ListRequest = { owner_name?: string; status?: DelayedStatus; limit: number; offset: number }

export function isDelayedId(id: unknown): id is string {
  return typeof id === 'string' && /^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i.test(id)
}

function checkId(id: unknown): asserts id is string {
  if (!isDelayedId(id)) throw new Error('Invalid delayed request ID.')
}

const path = '/seqapi/v1/async_search'

export class DelayedApi {
  constructor(private readonly http: AxiosInstance) {}

  async start(body: StartRequest, signal?: AbortSignal): Promise<string> {
    const { data } = await this.http.post<{ search_id: string }>(path + '/start', body, { signal })
    checkId(data?.search_id)
    return data.search_id
  }

  async list(body: ListRequest, signal?: AbortSignal): Promise<DelayedList> {
    const { data } = await this.http.post<DelayedList>(path + '/list', body, { signal })
    if (!Array.isArray(data?.searches) || data.searches.some(item =>
      !isDelayedId(item?.search_id) || !delayedStatuses.includes(item.status) || typeof item.request?.query !== 'string',
    )) throw new Error('Invalid delayed request list.')
    return data
  }

  async fetch(body: FetchRequest, signal?: AbortSignal): Promise<DelayedResult> {
    checkId(body.search_id)
    const { data } = await this.http.post<DelayedResult>(path + '/fetch', body, { signal })
    if (!delayedStatuses.includes(data?.status) || !data.request) throw new Error('Invalid delayed request result.')
    return data
  }

  async cancel(id: string, signal?: AbortSignal): Promise<void> {
    checkId(id)
    await this.http.post(path + '/' + id + '/cancel', undefined, { signal })
  }

  async delete(id: string, signal?: AbortSignal): Promise<void> {
    checkId(id)
    await this.http.delete(path + '/' + id, { signal })
  }
}

export function getDelayedApi() {
  const { config, http } = useSeqUi()
  return http(DelayedApi, config.apiUrl)
}
