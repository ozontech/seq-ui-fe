import { computed } from 'vue'
import type { RouteLocationNormalizedLoaded } from 'vue-router'
import { SEQ_UI_ROUTES } from '#seq-ui/routes'
import { logSource } from '#seq-ui/helpers/log-source'
import { useTimezoneStore } from '#seq-ui/stores/timezone'
import type { DelayedStatus } from '#seq-ui/api/services/delayed'

const badges = {
  in_progress: { label: 'In progress', tone: 'info' },
  done: { label: 'Completed', tone: 'success' },
  canceled: { label: 'Canceled', tone: 'neutral' },
  error: { label: 'Failed', tone: 'danger' },
} as const

export const statusBadge = (status: DelayedStatus) => badges[status]

// Share only the task and its source. List filters and returnTo belong to
// the current browser session and must not appear in a copied address.
export function delayedLocation(id: string, route: Pick<RouteLocationNormalizedLoaded, 'params' | 'query'>) {
  const { params, query } = logSource(route)
  return {
    name: SEQ_UI_ROUTES.delayedRequest,
    params: { ...params, id }, query,
  }
}

export function expired(expiresAt: string, now = Date.now()) {
  return Date.parse(expiresAt) <= now
}

export function progressPercent(progress: number) {
  return Number.isFinite(progress) ? Math.min(100, Math.max(0, Math.round(progress * 10000) / 100)) : 0
}

export function diskSize(bytes: string) {
  const value = Number(bytes)
  if (!Number.isFinite(value) || value < 0 || !bytes) return '—'
  const units = ['B', 'KiB', 'MiB', 'GiB', 'TiB', 'PiB', 'EiB']
  const unit = Math.min(units.length - 1, Math.floor(Math.log2(Math.max(1, value)) / 10))
  return (value / 1024 ** unit).toLocaleString('en', { maximumFractionDigits: 2 }) + ' ' + units[unit]
}

export function useDelayedDate() {
  const timezone = useTimezoneStore()
  const formatter = computed(() => new Intl.DateTimeFormat('en', {
    dateStyle: 'medium', timeStyle: 'medium', timeZone: timezone.timezone.name,
  }))
  return (value?: string) => value && Number.isFinite(Date.parse(value))
    ? formatter.value.format(new Date(value)) : '—'
}
