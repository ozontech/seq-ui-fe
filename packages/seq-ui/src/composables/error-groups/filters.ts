import { computed } from 'vue'
import { useRoute, useRouter, type LocationQuery, type LocationQueryRaw, type RouteParamsRaw } from 'vue-router'
import { withFieldCondition } from '#seq-ui/helpers/log-query'
import { logSource } from '#seq-ui/helpers/log-source'
import { useTimezoneStore } from '#seq-ui/stores/timezone'
import { SEQ_UI_ROUTES } from '#seq-ui/routes'
import { parsePeriod, periodQuery, periodRequest } from './period'

export const groupId = (id: unknown) =>
  typeof id === 'string' && /^[1-9]\d{0,19}$/.test(id) && BigInt(id) <= 18446744073709551615n ? id : undefined

export function groupFilters(query: LocationQuery) {
  const text = (key: string) => typeof query[key] === 'string' ? query[key].trim() : ''
  const service = text('service')
  // Details ignore release and custom filters without a service, while the
  // histogram would still apply them. Keep both requests on the same scope.
  const custom = service ? Object.fromEntries(Object.entries(query).filter(
    ([key, value]) => key.startsWith('filter.') && key.length > 7 && typeof value === 'string' && value !== '',
  ).map(([key, value]) => [key.slice(7), String(value)])) : {}
  return {
    service, env: text('env'), source: text('source'), release: service ? text('release') : '', custom,
  }
}

export type GroupFilters = ReturnType<typeof groupFilters>

export function groupBody({ service, source, release, env, custom }: GroupFilters) {
  return {
    service: service || undefined, release: release || undefined, source: source || undefined, env: env || undefined,
    filter: Object.keys(custom).length ? { custom } : undefined,
  }
}

export function useGroupFilters() {
  const route = useRoute()
  const router = useRouter()
  const filters = computed(() => groupFilters(route.query))
  const period = computed(() => parsePeriod(route.query))
  const timeRange = computed(() => periodRequest(period.value))

  function change(patch: LocationQueryRaw) {
    return router.push({ path: route.path, query: { ...route.query, ...patch }, hash: route.hash })
  }

  function apply(next: GroupFilters) {
    const patch: LocationQueryRaw = {
      service: next.service.trim() || undefined, source: next.source.trim() || undefined,
      env: next.env.trim() || undefined, release: next.release.trim() || undefined,
    }
    for (const key of Object.keys(route.query)) {
      if (key.startsWith('filter.')) patch[key] = undefined
    }
    for (const [key, value] of Object.entries(next.custom)) patch['filter.' + key] = value || undefined
    return change(patch)
  }

  function backLink() {
    const { returnTo, ...query } = route.query
    if (typeof returnTo === 'string' && /^\/(?![\/\\])/.test(returnTo)) {
      const target = router.resolve(returnTo)
      if (target.name === SEQ_UI_ROUTES.errorGroupsTop) return { to: target.fullPath, label: 'Back to top groups' }
      if (target.name === SEQ_UI_ROUTES.errorGroupsDiff) return { to: target.fullPath, label: 'Back to release comparison' }
      if (target.name === SEQ_UI_ROUTES.errorGroups) return { to: target.fullPath, label: 'Back to error groups' }
    }
    return { to: { name: SEQ_UI_ROUTES.errorGroups, params: logSource(route).params, query }, label: 'Back to error groups' }
  }

  return {
    filters, period, timeRange, change, apply, backLink,
    zoom: (from: string, to: string) => change(periodQuery({ from, to })),
  }
}

export function useGroupTime() {
  const timezone = useTimezoneStore()
  const formatter = computed(() => new Intl.DateTimeFormat('en', {
    dateStyle: 'medium', timeStyle: 'medium', timeZone: timezone.timezone.name,
  }))
  return (value: string) => Number.isFinite(Date.parse(value)) ? formatter.value.format(new Date(value)) : '—'
}

export function groupLogs(
  tags: Record<string, string> | undefined,
  lastSeen: string,
  env: string,
  params: RouteParamsRaw = {},
) {
  const end = Date.parse(lastSeen)
  const entries = Object.entries(tags ?? {})
  if (!Number.isFinite(end) || !entries.length) return
  // Never run an unrestricted or partially filtered query from malformed group tags.
  if (entries.some(([key, value]) => !/^[\w@.-]+$/.test(key) || typeof value !== 'string')) return
  const q = entries.map(([key, value]) => withFieldCondition('', { type: 'add', key, value })).join(' AND ')
  return {
    name: SEQ_UI_ROUTES.search, params,
    query: { q, env: env || undefined, from: new Date(end - 3600000).toISOString(), to: new Date(end).toISOString() },
  }
}
