import { combinedSeries, widgetGroups } from '#seq-ui/helpers/widget-series'
import type { AggregationTSData } from './aggregations'
import { countRate } from '#seq-ui/helpers/linear-series'
import type { DelayedResult, StartRequest } from '#seq-ui/api/services/delayed'
import { SeqapiV1AggregationFuncDto } from '#seq-ui/api/generated/seq-ui-server'
import { normalizeAggregation, normalizeAggregationTS } from './aggregations'
import { normalizeMessage } from './events'
import type { AggregationConfig } from '#seq-ui/types/aggregations'

export function delayedDocuments({ request, response, status }: DelayedResult) {
  if (status !== 'done' || !request.with_docs) return []
  return (response?.events ?? []).map(normalizeMessage)
}

function readMeta(meta?: string): Partial<AggregationConfig>[] {
  if (!meta) return []
  try {
    const parsed = JSON.parse(meta)
    return Array.isArray(parsed) ? parsed : [parsed]
  } catch {
    return []
  }
}

function savedCalculations(request: StartRequest, meta?: string): AggregationConfig[] {
  // A saved request is authoritative. Metadata only controls presentation,
  // and may be absent on requests created by other clients.
  const layout = readMeta(meta || request.meta)
  return (request.aggregations ?? []).map((query, index) => {
    const view = layout[index]
    return {
      widgetId: typeof view?.widgetId === 'string' && view.widgetId || undefined,
      widgetName: typeof view?.widgetName === 'string' && view.widgetName.trim() || undefined,
      field: query.field ?? '',
      groupBy: query.group_by,
      fn: query.agg_func ?? SeqapiV1AggregationFuncDto.AfCount,
      quantiles: query.quantiles ?? [],
      bucketRate: countRate(query.agg_func, query.interval ? 'linear-chart' : undefined,
        query.target_bucket_rate ?? view?.bucketRate),
      showType: query.interval ? 'linear-chart' : ['chart', 'pie-chart'].includes(view?.showType ?? '') ? 'chart' : 'table',
      width: Number.isFinite(view?.width) ? view.width : undefined,
      height: Number.isFinite(view?.height) ? view.height : undefined,
    }
  })
}

export function delayedWidgetConfigs(request: StartRequest, meta?: string) {
  return widgetGroups(savedCalculations(request, meta)).map(item => item.config)
}

export function delayedWidgets({ request, response, meta }: DelayedResult) {
  const layout = savedCalculations(request, meta)
  const queries = request.aggregations ?? []
  const buckets = response?.aggregations ?? []
  const series = response?.aggregations_ts ?? []
  const seriesCount = queries.filter(query => query.interval).length
  let seriesIndex = 0
  let bucketIndex = 0
  const calculations = queries.map((query, index) => {
    const config = layout[index]
    // The HTTP handler splits the two result kinds and drops empty
    // aggregations without returning their original indexes. A shorter
    // nonempty list cannot safely be matched to the requested fields.
    const ambiguous = query.interval
      ? series.length > 0 && series.length !== seriesCount
      : buckets.length > 0 && buckets.length !== queries.length - seriesCount
    const result = query.interval
      ? normalizeAggregationTS(ambiguous ? undefined : series[seriesIndex++]?.data?.result)
      : normalizeAggregation(ambiguous ? undefined : buckets[bucketIndex++]?.buckets)
    return {
      config,
      savedIntervals: query.interval ? [query.interval] : undefined,
      data: result.aggregation,
      total: result.total,
      error: ambiguous ? 'The server omitted some results. Cannot match the saved values to this field.' : undefined,
    }
  })

  const widgets = widgetGroups(layout).map(({ config, indexes }) => {
    const first = calculations[indexes[0]]
    if (!config.secondary) return first
    const parts = indexes.map(index => calculations[index].data as AggregationTSData)
    const data = combinedSeries(config, parts)
    const savedIntervals = indexes.flatMap(index => calculations[index].savedIntervals ?? [])
    return { ...first, config, data, total: data.length, savedIntervals }
  })

  const histogram = request.histogram?.interval || response?.histogram
    ? (response?.histogram?.buckets ?? [])
      .map(({ key, docCount }) => ({ timestamp: Number(key) / 1000, value: Number(docCount) }))
      .filter(({ timestamp, value }) => Number.isFinite(timestamp) && Number.isFinite(value))
      .sort((a, b) => a.timestamp - b.timestamp)
    : undefined
  return { widgets, histogram }
}

export function partialDelayedResult({ error, response }: DelayedResult) {
  return !!response?.partialResponse ||
    [error, response?.error].some(item => item?.code === 'ERROR_CODE_PARTIAL_RESPONSE')
}

export function delayedWarning(task: DelayedResult) {
  const { error, response } = task
  const messages = [error, response?.error].map(item => {
    if (item?.message) return item.message
    if (item?.code && !['ERROR_CODE_NO', 'ERROR_CODE_UNSPECIFIED', 'ERROR_CODE_PARTIAL_RESPONSE'].includes(item.code)) return item.code
  })
  if (partialDelayedResult(task)) messages.unshift('Partial results. Some data is missing.')
  return [...new Set(messages.filter(Boolean))].join(' ')
}
