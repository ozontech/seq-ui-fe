import { SeqapiV1AggregationFuncDto } from '#seq-ui/api/generated/seq-ui-server'
import { LINEAR_CHART_POINTS_LIMIT } from '#seq-ui/constants/search'
import { getClosestPrettyTime } from './closest-pretty-time'

export function linearStep(from: string, to: string) {
  const [step] = getClosestPrettyTime({ from, to, count: LINEAR_CHART_POINTS_LIMIT })
  return Math.max(1000, step)
}

export function countRate(fn: unknown, type: unknown, value: unknown) {
  if (fn !== SeqapiV1AggregationFuncDto.AfCount || type !== 'linear-chart' || typeof value !== 'string') return
  const match = /^([1-9]\d*)([smh])$/.exec(value)
  if (match && Number.isSafeInteger(Number(match[1]))) return value
}
