import { countRate } from '#seq-ui/helpers/linear-series'
import axios from 'axios'
import { DEFAULT_LIMIT } from '#seq-ui/constants/search'
import {
  Api, ContentType, SeqapiV1AggregationFuncDto, SeqapiV1OrderDto, SeqapiV1ErrorCodeDto,
  type SeqapiV1ErrorDto, type SeqapiV1AggregationTsQueryDto, type SeqapiV1SearchRequestDto,
} from '../generated/seq-ui-server'
import { isLogId, normalizeMessage } from '#seq-ui/normalizers/events'
import type { AggregationConfig } from '#seq-ui/types/aggregations'
import { normalizeAggregation, normalizeAggregationTS, type NormalizedAggregationTSType, type NormalizedAggregationType } from '#seq-ui/normalizers/aggregations'
import type { Message, Order } from '#seq-ui/types/messages'
import type { Keyword } from '#seq-ui/types/tokens'
import { normalizeBuckets } from '#seq-ui/normalizers/bucket'

export type PageRequest =
  | { offsetId?: string; offset?: never; withTotal?: false }
  | { offset: number; offsetId?: never; withTotal?: boolean }

export type FetchMessagesRequest = PageRequest & {
  limit?: number
  query?: string
  from?: string
  to?: string
  interval?: string
  order?: Order
}

// The generated DTO predates the search endpoint's snake_case cursor.
type SearchBody = SeqapiV1SearchRequestDto & { offset_id?: string }

export type FetchMessagesNormalizedData = Awaited<ReturnType<InstanceType<typeof SeqUiServerService>['fetchMessages']>>

export type ExportOptions = {
  limit: number
  offset: number
} & ({ format: 'csv'; fields: string[] } | { format: 'jsonl' })

export type ExportRequest = ExportOptions & { query: string; from: string; to: string }
export type SavedExportRequest = ExportOptions & { search_id: string }

export type ResponseType<T> = {
  data?: T
  error: Error | string | null
  warning?: string
}

// The generated aggregation_ts DTO still declares a string. Current servers
// send the same structured error as aggregation, even on success.
function aggregationStatus({ error, partialResponse }: {
  error?: string | { code?: string; message?: string }
  partialResponse?: boolean
}) {
  const code = typeof error === 'string' ? error : error?.code
  const message = typeof error === 'string' ? undefined : error?.message?.trim()
  if (code === SeqapiV1ErrorCodeDto.AecPartialResponse || partialResponse) {
    return { error: null, warning: message ? `Partial results. ${message}` : 'Partial results. Some data is missing.' }
  }
  if (code === SeqapiV1ErrorCodeDto.AecNo || (!message && (!code || code === 'ERROR_CODE_UNSPECIFIED'))) {
    return { error: null }
  }
  return { error: message || code || 'Could not load aggregation.' }
}

function widgetError(error?: SeqapiV1ErrorDto) {
  if (!error || error.code === SeqapiV1ErrorCodeDto.AecNo ||
    error.code === SeqapiV1ErrorCodeDto.AecPartialResponse) return
  return error.message || error.code
}

function searchPosition({ offset, offsetId, withTotal }: PageRequest) {
  if (offset !== undefined) {
    if (offsetId !== undefined || !Number.isInteger(offset) || offset < 0 || offset > 0x7fffffff) {
      throw new RangeError('Expected an int32 offset without a cursor')
    }
    if (withTotal !== undefined && typeof withTotal !== 'boolean') {
      throw new TypeError('Expected a boolean withTotal')
    }
    return { offset, withTotal }
  }
  if (withTotal !== undefined && withTotal !== false) throw new TypeError('Counting requires an offset')
  if (offsetId === undefined) return {}
  if (typeof offsetId !== 'string' || !offsetId.trim()) throw new TypeError('Expected a non-empty cursor')
  return { offset_id: offsetId }
}

function normalizeTotal(value: unknown, offset: number, limit: number, count: number) {
  if (typeof value !== 'number' && !(typeof value === 'string' && /^\d+$/.test(value))) return
  const total = Number(value)
  if (!Number.isSafeInteger(total) || total < 0) return
  // An empty page beyond the last event can still have a valid total.
  if (count === Math.min(limit, Math.max(0, total - offset))) return total
}

export class SeqUiServerService extends Api {
  async fetchMessages({
    query = '',
    limit = DEFAULT_LIMIT,
    from,
    to,
    interval = '',
    order,
    ...position
  }: FetchMessagesRequest, signal?: AbortSignal) {
    if (!Number.isInteger(limit) || limit < 1 || limit > 0x7fffffff) {
      throw new RangeError('Expected a positive int32 limit')
    }
    const orderEnumed = order === 'asc'
      ? SeqapiV1OrderDto.OASC
      : order === 'desc'
        ? SeqapiV1OrderDto.ODESC
        : undefined

    const body: SearchBody = {
      query,
      from,
      to,
      limit,
      ...searchPosition(position),
      order: orderEnumed,
      histogram: interval ? { interval } : undefined,
    }
    const { data: { total, events, histogram, partialResponse, error } } = await this.seqapiV1Search(body, { signal })
    const complete = !partialResponse && (!error || error.code === SeqapiV1ErrorCodeDto.AecNo)

    return {
      total: complete && position.withTotal
        ? normalizeTotal(total, position.offset, limit, events?.length ?? 0)
        : undefined,
      histogram: normalizeBuckets(histogram?.buckets || []),
      events: (events ?? []).map(normalizeMessage),
      partialResponse,
      error,
    }
  }

  async getLimits(signal?: AbortSignal) {
    const { data } = await this.seqapiV1GetLimits({ signal })
    return data
  }

  async getPinnedFields() {
    const { data: { fields = [] } } = await this.seqapiV1GetPinnedFields()
    return fields.map(({ name }) => name || '')
  }

  async streamExport(body: ExportRequest | SavedExportRequest, signal?: AbortSignal): Promise<Response> {
    // Keep host interceptors, credentials and baseURL. The generated JSON
    // endpoint would buffer and parse the whole file before returning.
    const response = await this.http.request<ReadableStream<Uint8Array>>({
      method: 'POST', path: 'search_id' in body ? '/seqapi/v1/async_search/export' : '/seqapi/v1/export',
      body, type: ContentType.Json,
      adapter: 'fetch', format: 'stream', timeout: 0, signal,
    })
    const headers = new Headers()
    for (const name of ['content-length', 'content-encoding', 'content-type']) {
      const value = response.headers[name]
      if (value != null) headers.set(name, String(value))
    }
    return new Response(response.status === 204 ? null : response.data, { status: response.status, headers })
  }

  async fetchKeywords(onSystemFields?: (fields: Keyword[]) => void) {
    const { data } = await this.seqapiV1GetFields()
    // Newer servers include the system field catalogue in this same response.
    const { system_fields, systemFields } = data as { system_fields?: Keyword[]; systemFields?: Keyword[] }
    onSystemFields?.(system_fields ?? systemFields ?? [])
    return data.fields || []
  }

  async fetchMessageById(id: string, signal?: AbortSignal): Promise<Message | null> {
    try {
      if (!isLogId(id)) return null
      const { data } = await this.seqapiV1GetEvent(encodeURIComponent(id), { signal })
      const event = data?.event
      if (!event || (!event.time && !Object.keys(event.data ?? {}).length)) return null
      if (event.id && event.id !== id) throw new Error('Unexpected event ID.')

      // Some responses omit the ID already supplied in the request path.
      return normalizeMessage({ ...event, id })
    } catch (error) {
      if (axios.isAxiosError(error) && error.response?.status === 404) return null
      throw error
    }
  }

  async fetchHistogram({ query = '', from, to, interval, intervalMs }: {
    from?: string
    to?: string
    query?: string
    interval: string
    intervalMs?: number
  }, signal?: AbortSignal) {
    const { data } = await this.seqapiV1GetHistogram({
      query,
      from,
      to,
      interval,
    }, { signal })
    const failure = widgetError(data.error)
    if (failure && !data.partialResponse) throw new Error(failure)
    const histogram = normalizeBuckets(data.histogram?.buckets ?? [], intervalMs)
    if (data.partialResponse || data.error?.code === SeqapiV1ErrorCodeDto.AecPartialResponse) histogram.partial = true
    return histogram
  }

  async fetchAggregation({ timeseries, ...args }: {
    query: string
    from: string
    to: string
    aggregations?: SeqapiV1AggregationTsQueryDto[]
		timeseries?: boolean
  }, signal?: AbortSignal) {
		let result: ResponseType<NormalizedAggregationType | NormalizedAggregationTSType> | null = null

		try {
			if (timeseries) {
				const { data } = await this.seqapiV1GetAggregationTs({
					...args,
				}, { signal })

				result = {
					data: normalizeAggregationTS(data.aggregations?.[0]?.data?.result),
					error: null,
				}
			} else {
				const { data } = await this.seqapiV1GetAggregation({
					...args,
				}, { signal })

				result = {
					data: normalizeAggregation(data.aggregations?.[0]?.buckets),
					error: null,
				}
			}
		} catch (error) {
			if (signal?.aborted || axios.isCancel(error)) return null

			if (axios.isAxiosError(error)) {
				result = { error: error.response?.data?.message || error.message }
			}
		}
		return result
  }

  async fetchAggregationsChunk({ aggs, timeseries, ...rest }: {
    aggs: (AggregationConfig & { interval: string })[]
    query: string
    from: string
    to: string
    timeseries?: boolean
  }, signal?: AbortSignal): Promise<ResponseType<(NormalizedAggregationType | NormalizedAggregationTSType | null)[]> | null> {
    const body = {
      ...rest,
      aggregations: aggs.map(({ field, quantiles, fn, groupBy, interval, bucketRate }) => ({
        target_bucket_rate: countRate(fn, timeseries ? 'linear-chart' : undefined, bucketRate),
        field,
        filter: '',
        interval,
        quantiles: fn === SeqapiV1AggregationFuncDto.AfQuantile ? quantiles : undefined,
        agg_func: fn,
        group_by: groupBy,
      })),
    }

    try {
      if (timeseries) {
        const { data } = await this.seqapiV1GetAggregationTs(body, { signal })
        const status = aggregationStatus(data)
        if (status.error) return status
        return {
          ...status,
          data: data.aggregations?.map(item => item && normalizeAggregationTS(item.data?.result)) ?? [],
        }
      }
      const { data } = await this.seqapiV1GetAggregation(body, { signal })
      const status = aggregationStatus(data)
      if (status.error) return status
      return {
        ...status,
        data: data.aggregations?.map(item => item && normalizeAggregation(item.buckets)) ?? [],
      }
    } catch (error) {
      if (signal?.aborted || axios.isCancel(error)) return null
      if (axios.isAxiosError<{ message?: string }>(error)) {
        return { error: error.response?.data?.message || error.message }
      }
      throw error
    }
  }
}
