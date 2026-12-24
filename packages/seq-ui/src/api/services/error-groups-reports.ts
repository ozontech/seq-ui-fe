import { getErrorGroupsApi, type ErrorGroup } from './error-groups'

export type TopGroup = Pick<ErrorGroup, 'hash' | 'source' | 'message' | 'seen_total'>
export type ReleaseGroup = Omit<ErrorGroup, 'seen_total'> & {
  release_infos: Record<string, { seen_total: number }>
}

type Filters = { env?: string; source?: string }
type TopRequest = Filters & { time_range?: { duration: string } | { from: string; to: string } }
export type ReleaseRequest = Filters & {
  service: string
  releases: [string, string]
  order: 'frequent' | 'latest' | 'oldest'
}

// Hash is a decimal uint64 string in the HTTP contract. Never coerce it to Number.
export async function report<T extends { hash: string }>(
  endpoint: 'groups' | 'top_groups' | 'diff_by_releases',
  body: object,
  offset: number,
  limit: number,
  signal: AbortSignal,
) {
  const { groups, total } = await getErrorGroupsApi().post<{ groups: T[]; total?: number }>(
    endpoint, { ...body, offset, limit, with_total: true }, signal,
  )
  if (!Array.isArray(groups) || groups.some(item => typeof item.hash !== 'string' || !/^\d+$/.test(item.hash))) {
    throw new Error('Invalid error group report')
  }
  return { groups, total: total !== undefined && Number.isSafeInteger(total) && total >= 0 ? total : undefined }
}

export function getTopGroups(params: TopRequest, offset: number, limit: number, signal: AbortSignal) {
  return report<TopGroup>('top_groups', params, offset, limit, signal)
}

export function getReleaseDiff(params: ReleaseRequest, offset: number, limit: number, signal: AbortSignal) {
  return report<ReleaseGroup>('diff_by_releases', params, offset, limit, signal)
}
