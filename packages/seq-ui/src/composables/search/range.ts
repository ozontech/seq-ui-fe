import { isValid, parseISO } from 'date-fns'

import { defaultFrom } from '#seq-ui/constants/search'
import { durationToSeconds, secondsToSingleUnitDuration } from '#seq-ui/helpers/duration'
import type { Duration } from '#seq-ui/types/duration'

// Relative boundaries are seconds before the same instant. Absolute ones are UTC ISO strings.
export type TimeRange =
  | Readonly<{ from: number; to: number }>
  | Readonly<{ from: string; to: string }>

export const defaultRange = Object.freeze({ from: durationToSeconds(defaultFrom()), to: 0 })

export function parseRange(from: string | undefined, to: string | undefined): TimeRange {
  const start = from ?? String(defaultRange.from)
  const end = to ?? '0'
  if (/^\d+$/.test(start) && /^\d+$/.test(end)) {
    const seconds = Number(start)
    if (seconds > Number(end) && isValid(new Date(Date.now() - seconds * 1000))) {
      return { from: seconds, to: Number(end) }
    }
  } else if (start.includes('-') && end.includes('-')) {
    const a = parseISO(start)
    const b = parseISO(end)
    if (a < b) return { from: a.toISOString(), to: b.toISOString() }
  }
  return defaultRange
}

export function toRange(from: Duration, to: Duration): TimeRange {
  if (from.date && to.date && from.date < to.date) {
    return { from: from.date.toISOString(), to: to.date.toISOString() }
  }
  if (from.date || to.date) return defaultRange
  return parseRange(String(durationToSeconds(from)), String(durationToSeconds(to)))
}

export const toDuration = (boundary: number | string): Duration =>
  typeof boundary === 'number' ? secondsToSingleUnitDuration(boundary) : { date: new Date(boundary) }

export function resolveRange(range: TimeRange, now = Date.now()) {
  const resolve = (boundary: number | string) =>
    typeof boundary === 'number' ? new Date(now - boundary * 1000).toISOString() : boundary
  return { from: resolve(range.from), to: resolve(range.to) }
}
