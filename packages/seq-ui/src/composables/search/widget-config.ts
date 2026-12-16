import { countRate } from '#seq-ui/helpers/linear-series'
import { isValid, parseISO, sub } from 'date-fns'
import { SeqapiV1AggregationFuncDto } from '#seq-ui/api/generated/seq-ui-server'
import type { AggregationMetric, AggregationConfig, AggregationShowType } from '#seq-ui/types/aggregations'
import type { Duration } from '#seq-ui/types/duration'

function duration(value: unknown): Duration | undefined {
  if (!value || typeof value !== 'object') return
  if ('date' in value) {
    const date = typeof value.date === 'string' ? parseISO(value.date) : value.date
    if (date instanceof Date && isValid(date)) return { date: new Date(date) }
    return
  }
  const result: Duration = {}
  for (const key of ['years', 'months', 'weeks', 'days', 'hours', 'minutes', 'seconds'] as const) {
    const n = (value as Duration)[key]
    if (n && Number.isSafeInteger(n) && n > 0) result[key] = n
  }
  if (Object.keys(result).length && isValid(sub(new Date(), result))) return result
}

export function supportsFunction(fn: string | undefined, showType?: AggregationShowType) {
  return Object.values(SeqapiV1AggregationFuncDto).some(value => value === fn) &&
    !(fn === SeqapiV1AggregationFuncDto.AfUnique && showType === 'linear-chart')
}

function readMetric(ag: AggregationMetric, showType: AggregationShowType | undefined, compound: boolean) {
  if (!ag || !supportsFunction(ag.fn, showType)) return
  const field = typeof ag.field === 'string' ? ag.field : ''
  const groupBy = typeof ag.groupBy === 'string' ? ag.groupBy : undefined
  // Single calculations created by older clients can be ungrouped.
  // In a compound chart validate both calculations before dispatching either.
  if (compound && ag.fn !== SeqapiV1AggregationFuncDto.AfCount && !groupBy?.trim()) return
  // A legacy count may have stored its only field under groupBy.
  const name = field || (ag.fn === SeqapiV1AggregationFuncDto.AfCount && groupBy)
  if (!name || !name.trim()) return
  const result: AggregationMetric = { field: name, fn: ag.fn }
  if (groupBy && field) result.groupBy = groupBy
  if (Array.isArray(ag.quantiles) && ag.quantiles.length && ag.quantiles.every(Number.isFinite)) {
    result.quantiles = [...ag.quantiles]
  }
  if (ag.fn === SeqapiV1AggregationFuncDto.AfQuantile &&
    (!result.quantiles || result.quantiles.some(value => value < 0.01 || value > 0.99))) return
  const rate = countRate(ag.fn, showType, ag.bucketRate)
  if (compound && ag.fn === SeqapiV1AggregationFuncDto.AfCount && ag.bucketRate && !rate) return
  if (rate) result.bucketRate = rate
  return result
}

// Project both live widgets and URL records onto configuration only. Response
// fields (data, total, updatedAt) must never participate in navigation.
export function aggregationConfig(value: unknown): AggregationConfig | undefined {
  if (!value || typeof value !== 'object') return
  const ag = value as AggregationConfig
  const metric = readMetric(ag, ag.showType, ag.secondary !== undefined)
  if (!metric) return
  const result: AggregationConfig = { ...metric }
  if (typeof ag.widgetName === 'string' && ag.widgetName.trim()) result.widgetName = ag.widgetName.trim()
  if (typeof ag.widgetId === 'string' && ag.widgetId) result.widgetId = ag.widgetId
  if (ag.secondary !== undefined) {
    if (ag.showType !== 'linear-chart') return
    const secondary = readMetric(ag.secondary, ag.showType, true)
    if (!secondary) return
    result.secondary = secondary
  }
  if (typeof ag.query === 'string' && ag.query) result.query = ag.query
  if (ag.width && Number.isFinite(ag.width)) result.width = ag.width
  if (ag.height && Number.isFinite(ag.height)) result.height = ag.height
  if ('showType' in value && value.showType === 'pie-chart') result.showType = 'chart'
  if (ag.showType === 'table' || ag.showType === 'chart' || ag.showType === 'linear-chart') {
    result.showType = ag.showType
  }
  if (ag.rangeType === 'absolute' || ag.rangeType === 'relative') result.rangeType = ag.rangeType
  const from = duration(ag.from)
  const to = duration(ag.to)
  if (from) result.from = from
  if (to) result.to = to
  return result
}
