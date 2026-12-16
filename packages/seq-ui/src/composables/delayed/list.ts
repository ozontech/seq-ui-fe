import { computed, onScopeDispose, ref, shallowRef, watch } from 'vue'
import { isAxiosError } from 'axios'
import type { LocationQuery } from 'vue-router'
import { useSeqUi } from '#seq-ui/adapters'
import { delayedStatuses, getDelayedApi, type DelayedItem, type ListRequest } from '#seq-ui/api/services/delayed'
import { expired } from './common'

const pageSize = 20

export function listFilters(query: LocationQuery) {
  const author = typeof query.author === 'string' ? query.author.trim() : ''
  const search = typeof query.search === 'string' ? query.search.trim() : ''
  const status = delayedStatuses.find(status => status === query.status)
  return { author, search, status, isOwn: query.isOwn === 'true' }
}

export function searchLoaded(items: DelayedItem[], search: string) {
  const text = search.trim().toLowerCase()
  if (!text) return items
  return items.filter(item => item.search_id.toLowerCase().includes(text) || item.request.query.toLowerCase().includes(text))
}

type Scope = Pick<ListRequest, 'owner_name' | 'status'>
type Mode = 'refresh' | 'more' | 'poll'

export function useDelayedList(filters: () => Scope | undefined, pollMs = 10_000) {
  const items = shallowRef<DelayedItem[]>([])
  const mode = ref<Mode>()
  const hasMore = ref(false)
  const warning = ref('')
  const error = ref('')
  const now = ref(Date.now())
  const loading = computed(() => !!mode.value)
  let retryMode: Mode = 'refresh'
  let active: AbortController | undefined
  let pollTimer: ReturnType<typeof setTimeout> | undefined
  let expiryTimer: ReturnType<typeof setTimeout> | undefined
  let offset = 0
  let disposed = false

  const user = () => useSeqUi().auth.user.value?.name
  const scope = computed(() => user() ? filters() : undefined)
  const visible = () => typeof document === 'undefined' || !document.hidden

  function stop() {
    clearTimeout(pollTimer)
    clearTimeout(expiryTimer)
    active?.abort()
    active = mode.value = undefined
  }

  function schedule() {
    clearTimeout(pollTimer)
    clearTimeout(expiryTimer)
    now.value = Date.now()
    if (disposed || !visible() || loading.value || !scope.value) return
    const live = items.value.filter(item => !expired(item.expires_at, now.value))
    if (!error.value && live.some(item => item.status === 'in_progress')) {
      pollTimer = setTimeout(() => load('poll'), pollMs)
    }
    const next = live.reduce((time, item) => {
      const end = Date.parse(item.expires_at)
      return Number.isFinite(end) ? Math.min(time, end) : time
    }, Infinity)
    if (Number.isFinite(next)) expiryTimer = setTimeout(schedule, Math.min(next - now.value, 2_147_483_647))
  }

  async function load(kind: Mode) {
    const params = scope.value
    if (!params || disposed || active) return
    clearTimeout(pollTimer)
    const controller = new AbortController()
    active = controller
    mode.value = kind
    error.value = ''
    const more = kind === 'more'
    // Refresh the loaded window as one snapshot. Insertions or deletions at
    // the front shift every subsequent offset, including completed rows.
    const limit = more ? pageSize : Math.max(pageSize, Math.ceil(offset / pageSize) * pageSize)
    try {
      const result = await getDelayedApi().list({ ...params, limit, offset: more ? offset : 0 }, controller.signal)
      if (controller.signal.aborted) return
      const { searches, error: issue } = result
      const merged = more ? [...items.value, ...searches] : searches
      items.value = Array.from(new Map(merged.map(item => [item.search_id, item])).values())
      offset = (more ? offset : 0) + searches.length
      hasMore.value = searches.length === limit
      const partial = issue?.code && issue.code !== 'ERROR_CODE_NO' && issue.code !== 'ERROR_CODE_UNSPECIFIED'
      warning.value = issue?.message || (partial ? 'The server returned a partial list.' : '')
    } catch (reason) {
      if (controller.signal.aborted) return
      const status = isAxiosError(reason) && reason.response?.status
      if (status === 401 || status === 403) {
        clear()
        error.value = 'Access denied.'
        retryMode = 'refresh'
      } else {
        error.value = 'Could not load delayed requests.'
        retryMode = more ? 'more' : 'refresh'
      }
    } finally {
      if (active === controller) {
        active = mode.value = undefined
        schedule()
      }
    }
  }

  function clear() {
    items.value = []
    offset = 0
    hasMore.value = false
    warning.value = error.value = ''
  }

  function refresh() {
    stop()
    return load('refresh')
  }

  function remove(id: string) {
    items.value = items.value.filter(item => item.search_id !== id)
    return refresh()
  }

  watch([
    () => JSON.stringify(scope.value), user,
    () => useSeqUi().config.apiUrl, () => useSeqUi().http,
  ], () => {
    clear()
    void refresh()
  }, { immediate: true })

  function visibilityChange() {
    if (!visible()) {
      clearTimeout(pollTimer)
      clearTimeout(expiryTimer)
    } else if (!loading.value) void load('refresh')
  }
  if (typeof document !== 'undefined') document.addEventListener('visibilitychange', visibilityChange)
  onScopeDispose(() => {
    disposed = true
    stop()
    if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', visibilityChange)
  })

  return {
    items, loading, mode, warning, error, now, hasMore, refresh, remove,
    loadMore: () => { if (hasMore.value && !error.value) return load('more') },
    retry: () => { if (error.value) return load(retryMode) },
  }
}
