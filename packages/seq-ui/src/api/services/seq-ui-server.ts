import axios from 'axios'
import { Api, SeqapiV1AggregationFuncDto, SeqapiV1OrderDto, SeqapiV1ErrorCodeDto, type SeqapiV1ErrorDto, type SeqapiV1AggregationTsQueryDto } from '../generated/seq-ui-server'
import { normalizeEvent, normalizeMessage } from '#seq-ui/normalizers/events'
import type { AggregationConfig } from '#seq-ui/types/aggregations'
import { normalizeAggregation, normalizeAggregationTS, type NormalizedAggregationTSType, type NormalizedAggregationType } from '#seq-ui/normalizers/aggregations'
import type { Message, Order } from '#seq-ui/types/messages'
import { normalizeBuckets } from '#seq-ui/normalizers/bucket'

export type FetchMessagesNormalizedData = Awaited<ReturnType<InstanceType<typeof SeqUiServerService>['fetchMessages']>>

export type ResponseType<T> = {
  data?: T
  error: Error | string | null
}

function widgetError(error?: SeqapiV1ErrorDto) {
  if (!error || error.code === SeqapiV1ErrorCodeDto.AecNo ||
    error.code === SeqapiV1ErrorCodeDto.AecPartialResponse) return
  return error.message || error.code
}

export class SeqUiServerService extends Api {
  async fetchMessages({
    offset = 0,
    query = '',
    limit = 100,
    from,
    to,
    interval = '',
    order
  }: {
    limit?: number
    offset?: number
    query?: string
    from?: string
    to?: string
    interval?: string
    order?: Order
  }, signal?: AbortSignal) {
    const orderEnumed = order === 'asc'
      ? SeqapiV1OrderDto.OASC
      : order === 'desc'
        ? SeqapiV1OrderDto.ODESC
        : undefined

    const { data: { total, events, histogram, partialResponse, error } } = await this.seqapiV1Search({
      query,
      from,
      to,
      limit,
      offset,
      order: orderEnumed,
      histogram: interval ? { interval } : undefined,
    }, { signal })

    return {
      total: Number(total),
      histogram: normalizeBuckets(histogram?.buckets || []),
      events: (events ?? []).map(normalizeMessage),
      partialResponse,
      error,
    }
  }

  async getLimits() {
    return {
      maxExportLimit: 1
    }
  }

  async getLogsLifespan() {
    return {
      lifespan: 1
    }
  }

  async getPinnedFields() {
    const { data: { fields = [] } } = await this.seqapiV1GetPinnedFields()
    return fields.map(({ name }) => name || '')
  }

  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  async streamExport(body: unknown): Promise<Response> {
    return {} as Response
  }

  async fetchKeywords() {
    const { data } = await this.seqapiV1GetFields()
    return data.fields || []
  }

  async fetchMessageById(id: string, signal?: AbortSignal): Promise<Message | null> {
    try {
      const { data } = await this.seqapiV1GetEvent(id, { signal })
      const event = data?.event
      if (!event?.data || !Object.keys(event.data).length) return null

      return normalizeMessage(normalizeEvent(event))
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
    return normalizeBuckets(data.histogram?.buckets ?? [], intervalMs)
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
      aggregations: aggs.map(({ field, quantiles, fn, groupBy, interval }) => ({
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
        if (data.error) return { error: data.error }
        return {
          data: data.aggregations?.map(item => item && normalizeAggregationTS(item.data?.result)) ?? [],
          error: null,
        }
      }
      const { data } = await this.seqapiV1GetAggregation(body, { signal })
      const failure = widgetError(data.error)
      if (failure && !data.partialResponse) return { error: failure }
      return {
        data: data.aggregations?.map(item => item && normalizeAggregation(item.buckets)) ?? [],
        error: null,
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
