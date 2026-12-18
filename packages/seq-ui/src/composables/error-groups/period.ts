import { parseISO } from 'date-fns'
import type { LocationQuery } from 'vue-router'

export type ErrorPeriodValue = { duration: string } | { from: string; to: string }
export const MIN_PERIOD_MS = 10 * 60 * 1000
export const PERIOD_ERROR = 'Choose a period of at least 10 minutes.'

function durationMs(duration: string) {
  const units: Record<string, number> = { s: 1000, m: 60_000, h: 3_600_000 }
  return Number(duration.slice(0, -1)) * units[duration.slice(-1)]
}

export const periods = [
  ['1h', 'Last hour'], ['24h', 'Last 24 hours'], ['168h', 'Last 7 days'],
  ['720h', 'Last 30 days'], ['2160h', 'Last 90 days'], ['all', 'All time'],
] as const

export function parsePeriod({ from, to, duration }: LocationQuery): ErrorPeriodValue {
  if (typeof from === 'string' && typeof to === 'string' && from.includes('-') && to.includes('-')) {
    const start = parseISO(from)
    const end = parseISO(to)
    if (start <= end) return { from: start.toISOString(), to: end.toISOString() }
  }
  return { duration: typeof duration === 'string' && (duration === 'all' || /^\d{1,6}[smh]$/.test(duration))
    ? duration : '24h' }
}

// An omitted range means all time on the server. Keep invalid ranges distinct
// so a short deep link cannot accidentally trigger an unrestricted report.
export function periodRequest(value: ErrorPeriodValue) {
  if ('duration' in value && value.duration === 'all') return undefined
  const ms = 'duration' in value ? durationMs(value.duration) : Date.parse(value.to) - Date.parse(value.from)
  return ms >= MIN_PERIOD_MS ? value : null
}

function periodBounds(period: ErrorPeriodValue | undefined, now: number) {
  if (!period) return
  if ('from' in period) return { min: Date.parse(period.from), max: Date.parse(period.to) }
  if (period.duration !== 'all') return { min: now - durationMs(period.duration), max: now }
}

// The plot extends half a bucket past each end. Clip to the original
// request (including its fixed reference time) before validating the zoom.
export function histogramSelection(period: ErrorPeriodValue | undefined, now: number, from: number, to: number) {
  const bounds = periodBounds(period, now)
  const start = bounds ? Math.max(from, bounds.min) : from
  const end = bounds ? Math.min(to, bounds.max) : to
  if (end - start < MIN_PERIOD_MS) return
  return { from: new Date(start).toISOString(), to: new Date(end).toISOString() }
}

export function histogramScale(
  period: ErrorPeriodValue | undefined, now: number, interval: number, first: number, last: number,
) {
  const step = interval * 1000
  if (!Number.isSafeInteger(step) || step <= 0) return
  const bounds = periodBounds(period, now)
  let min = bounds?.min ?? first
  let max = bounds?.max ?? last
  if (!bounds && first === last) {
    min -= step
    max += step
  }
  // The chart generates a regular grid from min and only draws samples on
  // that grid. Anchor it to a bucket, including quiet time on both sides.
  min = first - Math.round((first - min) / step) * step
  max = last + Math.round((max - last) / step) * step
  if (!Number.isFinite(min) || !Number.isFinite(max) || (max - min) / step > 100_000) return
  return { min, max: Math.max(min + step, max), step }
}

export const periodQuery = (value: ErrorPeriodValue) =>
  'duration' in value ? { duration: value.duration, from: undefined, to: undefined }
    : { duration: undefined, from: value.from, to: value.to }
