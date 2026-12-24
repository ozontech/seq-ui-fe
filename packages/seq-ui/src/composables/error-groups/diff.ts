import { computed, watchEffect } from 'vue'
import type { LocationQuery } from 'vue-router'
import { getReleaseDiff, type ReleaseGroup, type ReleaseRequest } from '#seq-ui/api/services/error-groups-reports'
import { useGroupReport } from './report'

export function releaseFilters(query: LocationQuery) {
  const text = (value: LocationQuery[string]) => typeof value === 'string' ? value.trim() : ''
  return {
    service: text(query.service),
    env: text(query.env),
    source: text(query.source),
    release1: text(query.release1),
    release2: text(query.release2),
  }
}

export function releaseRequest(
  filters: ReturnType<typeof releaseFilters>,
  order: ReleaseRequest['order'],
  previous?: ReleaseRequest,
): ReleaseRequest | undefined {
  const { service, release1, release2, env, source } = filters
  if (!service || !release1 || !release2 || release1 === release2) return
  // The endpoint groups by the set of releases. Swapping the two columns is
  // local and must not drop already loaded pages or restart in-flight work.
  const swapped = previous?.releases[0] === release2 && previous.releases[1] === release1
  return {
    service, order, env: env || undefined, source: source || undefined,
    releases: swapped ? previous.releases : [release1, release2],
  }
}

export function releaseCount(group: ReleaseGroup, release: string) {
  return group.release_infos?.[release]?.seen_total
}

export function onlyOneRelease(group: ReleaseGroup, first: string, second: string) {
  const a = releaseCount(group, first)
  const b = releaseCount(group, second)
  return (a === 0 && b > 0) || (b === 0 && a > 0)
}

export function useReleaseReport(params: () => ReleaseRequest | undefined, unique: () => boolean) {
  const limit = 20
  const report = useGroupReport(params, getReleaseDiff, limit)
  const visible = computed(() => {
    const pair = params()?.releases
    if (!pair || !unique()) return report.groups.value
    return report.groups.value.filter(group => onlyOneRelease(group, pair[0], pair[1]))
  })
  // A server page may contain only shared groups. Follow the original offset
  // until there are enough visible rows, stopping on failure or a pair change.
  watchEffect(() => {
    if (unique() && !report.loading.value && report.hasMore.value && !report.error.value && visible.value.length < limit) {
      void report.loadMore()
    }
  })
  return { report, visible }
}
