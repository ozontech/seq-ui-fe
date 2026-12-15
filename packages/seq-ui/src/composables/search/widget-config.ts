import { isValid, parseISO, sub } from 'date-fns'
import { SeqapiV1AggregationFuncDto } from '#seq-ui/api/generated/seq-ui-server'
import type { AggregationConfig } from '#seq-ui/types/aggregations'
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

// Project both live widgets and URL records onto configuration only. Response
// fields (data, total, updatedAt) must never participate in navigation.
export function aggregationConfig(value: unknown): AggregationConfig | undefined {
  if (!value || typeof value !== 'object') return
  const ag = value as AggregationConfig
  if (!Object.values(SeqapiV1AggregationFuncDto).includes(ag.fn)) return
  const field = typeof ag.field === 'string' ? ag.field : ''
  const groupBy = typeof ag.groupBy === 'string' ? ag.groupBy : undefined
  if (!field && !groupBy) return

  const result: AggregationConfig = { field, fn: ag.fn }
  if (groupBy) result.groupBy = groupBy
  if (typeof ag.query === 'string' && ag.query) result.query = ag.query
  if (ag.width && Number.isFinite(ag.width)) result.width = ag.width
  if (ag.height && Number.isFinite(ag.height)) result.height = ag.height
  if (Array.isArray(ag.quantiles) && ag.quantiles.length && ag.quantiles.every(Number.isFinite)) {
    result.quantiles = [...ag.quantiles]
  }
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
