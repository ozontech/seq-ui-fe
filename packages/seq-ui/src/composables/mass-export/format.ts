import type { ExportJob } from '#seq-ui/api/services/mass-export'
import { formatInTimezone } from '#seq-ui/helpers/date-fns-tz'

export const exportStatus = {
  UNSPECIFIED: { label: 'Unknown', tone: 'neutral' },
  START: { label: 'Started', tone: 'info' },
  FINISH: { label: 'Completed', tone: 'success' },
  CANCEL: { label: 'Canceled', tone: 'warning' },
  FAIL: { label: 'Failed', tone: 'danger' },
} as const

export function resultLink(job: ExportJob) {
  if (job.status !== 'FINISH' || !job.links) return
  const url = job.links.trim()
  if (/[\r\n\t]/.test(url)) return
  if (/^\/(?![\\/])/.test(url)) return url
  try {
    const parsed = new URL(url)
    if (['https:', 'http:'].includes(parsed.protocol) && !parsed.username && !parsed.password) return parsed.href
  } catch {
    return
  }
}

export function exportDate(value: string | undefined, timezone: string) {
  return value && !value.startsWith('0001-01-01') && Number.isFinite(Date.parse(value))
    ? formatInTimezone(value, 'yyyy-MM-dd HH:mm:ss', timezone) : '—'
}

export function exportBytes(value?: number) {
  if (value === undefined || !Number.isFinite(value) || value < 0) return '—'
  const units = ['B', 'KiB', 'MiB', 'GiB', 'TiB', 'PiB', 'EiB']
  const unit = Math.min(units.length - 1, Math.floor(Math.log2(Math.max(1, value)) / 10))
  return (value / 1024 ** unit).toLocaleString('en', { maximumFractionDigits: 2 }) + ' ' + units[unit]
}
