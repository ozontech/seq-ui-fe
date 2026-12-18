import { computed, onScopeDispose, ref, shallowRef, watch } from 'vue'
import { isAxiosError } from 'axios'
import { useSeqUi } from '#seq-ui/adapters'
import { getDelayedApi, isDelayedId, type DelayedResult } from '#seq-ui/api/services/delayed'
import { DEFAULT_LIMIT as pageSize } from '#seq-ui/constants/search'
import { firstView, pagePosition, totalPages, type ResultView } from '#seq-ui/helpers/log-pagination'
import { delayedDocuments, delayedWarning } from '#seq-ui/normalizers/delayed-result'
import type { Log, Order } from '#seq-ui/types/messages'
import { useLogCompare } from '../search/use-log-compare'
import { expired } from './common'

const unavailable = 'This delayed request is unavailable. It may have been deleted or expired.'
const expiredMessage = 'This delayed request has expired.'
type Load = { direction: Order; view: ResultView; offset: number; checkOnly?: boolean }

export function delayedCounts(task: DelayedResult | undefined, loaded: number, previousTotal?: string) {
  const raw = task?.response?.total ?? previousTotal
  const size = task?.request.size
  const limit = task?.request.with_docs && size !== undefined && size > 0 && Number.isSafeInteger(size) ? size : undefined
  // The HTTP total is an int64 string. Preserve its digits for display even
  // when only the smaller document cap can be represented as a JS number.
  const valid = typeof raw === 'string' ? /^\d+$/.test(raw) : Number.isSafeInteger(raw)
  const matching = valid && Number(raw) >= loaded ? String(raw) : undefined
  const capped = matching !== undefined && limit !== undefined && Number(matching) > limit
  const available = capped ? limit : Number(matching)
  return {
    matching, limit, loaded, capped,
    available: Number.isSafeInteger(available) ? available : undefined,
  }
}

function accessError(reason: unknown) {
  if (!isAxiosError(reason)) return
  const status = reason.response?.status
  if (status === 401 || status === 403) return 'Access denied.'
  if (status === 410) return expiredMessage
  // The HTTP service also reports a missing database record as a 500.
  if (status === 404 || (status === 500 && /failed to get async search by id/i.test(
    JSON.stringify(reason.response?.data),
  ))) return unavailable
}

export function useDelayedResult(id: () => string | undefined, pollMs = 10_000) {
  const task = shallowRef<DelayedResult>()
  const rows = shallowRef<Log[]>([])
  const order = ref<Order>('desc')
  const pending = shallowRef<Load>()
  const loading = computed(() => !!pending.value)
  const error = ref('')
  const warning = ref('')
  const more = ref(false)
  // Saved events can have expired in the live index. Keep the two selected
  // snapshots across pages without ever looking up IDs in the live search.
  const compare = useLogCompare({ fetchLog: async () => null })
  const view = shallowRef<ResultView>(firstView('scroll'))
  const displayedPage = ref<number | null>(null)
  const counts = shallowRef(delayedCounts(undefined, 0))
  const pages = computed(() => totalPages(counts.value.available, pageSize))
  const pageTransition = computed(() => view.value.mode === 'pages' || displayedPage.value !== null)
  const pageError = computed(() => pageTransition.value ? error.value : '')
  const isChangingPage = computed(() => pageTransition.value && loading.value)
  const user = () => useSeqUi().auth.user.value?.name
  const showLoadMore = computed(() => !pageTransition.value && more.value && !error.value)
  const hasMore = computed(() => showLoadMore.value && !loading.value)
  const appending = computed(() => !pageTransition.value && !!pending.value?.offset)
  const refreshing = computed(() => loading.value && !pending.value?.checkOnly && !appending.value && !pageTransition.value)
  let active: AbortController | undefined
  let failed: Load | undefined
  let pollTimer: ReturnType<typeof setTimeout> | undefined
  let expiryTimer: ReturnType<typeof setTimeout> | undefined
  let disposed = false

  function clear(message = '') {
    clearTimeout(pollTimer)
    clearTimeout(expiryTimer)
    active?.abort()
    active = undefined
    failed = undefined
    task.value = undefined
    counts.value = delayedCounts(undefined, 0)
    pending.value = undefined
    more.value = false
    rows.value = []
    error.value = message
    warning.value = ''
    order.value = 'desc'
    view.value = firstView('scroll')
    displayedPage.value = null
    compare.reset()
  }

  function checkExpiry() {
    clearTimeout(expiryTimer)
    if (!task.value) return
    const delay = Date.parse(task.value.expires_at) - Date.now()
    if (delay <= 0) clear(expiredMessage)
    else if (Number.isFinite(delay)) expiryTimer = setTimeout(checkExpiry, Math.min(delay, 2_147_483_647))
  }

  async function load(operation: Load) {
    const { direction, offset, checkOnly, view: target } = operation
    const search_id = id()
    if (disposed || !search_id || !user()) return
    if (!isDelayedId(search_id)) return clear('Invalid delayed request ID.')
    clearTimeout(pollTimer)
    active?.abort()
    const controller = new AbortController()
    active = controller
    view.value = target
    pending.value = operation
    error.value = ''
    failed = undefined
    const body = { search_id, order: direction, limit: pageSize, offset }
    try {
      const result = await getDelayedApi().fetch(body, controller.signal)
      if (controller.signal.aborted) return
      if (expired(result.expires_at)) return clear(expiredMessage)
      // On tab focus check whether the task still exists. Do not lose already
      // loaded pages, expanded rows or local widget state for a completed task.
      if (checkOnly && task.value?.status === 'done' && result.status === 'done') return
      const batch = delayedDocuments(result)
      const notice = delayedWarning(result)
      // Some transports report page failures in a successful HTTP response.
      // Keep the last readable slice and the exact operation for Retry.
      if (result.status === 'done' && !batch.length && notice && rows.value.length) {
        failed = operation
        error.value = notice
        return
      }
      const append = target.mode === 'scroll' && offset > 0 && result.status === 'done'
      const next = append ? rows.value.concat(batch) : batch
      // A later response can supply the first known total or omit a known
      // one. Keep counts separate from the saved chart snapshot.
      const previousTotal = task.value?.status === 'done' && result.status === 'done' ? counts.value.matching : undefined
      counts.value = delayedCounts(result, next.length, previousTotal)
      const { available: total, limit } = counts.value
      more.value = batch.length > 0 && (!limit || next.length < limit) &&
        (total != null && Number.isFinite(total) ? next.length < total : batch.length === pageSize)
      // Only the document slice changes between successful pages. Keep the
      // original widget data even if later fetches omit the aggregations.
      if (result.status !== 'done' || task.value?.status !== 'done') task.value = result
      if (result.status !== 'done') {
        compare.reset()
        view.value = firstView('scroll')
      }
      displayedPage.value = view.value.mode === 'pages' ? view.value.page : null
      warning.value = notice || (append ? warning.value : '')
      rows.value = next
      order.value = direction
      checkExpiry()
      if (result.status === 'in_progress' && (typeof document === 'undefined' || !document.hidden)) {
        pollTimer = setTimeout(refresh, pollMs)
      }
    } catch (reason) {
      if (controller.signal.aborted) return
      const denied = accessError(reason)
      if (denied) clear(denied)
      else {
        failed = operation
        error.value = pageTransition.value ? 'The saved documents could not be retrieved.'
          : offset ? 'Could not load more documents.' : 'Could not load the delayed request.'
      }
    } finally {
      if (active === controller) {
        active = undefined
        pending.value = undefined
      }
    }
  }

  function refresh(checkOnly = false) {
    const page = displayedPage.value
    return load({
      direction: order.value, view: page ? { mode: 'pages', page } : firstView('scroll'),
      offset: page ? (page - 1) * pageSize : 0, checkOnly,
    })
  }
  const retry = () => failed ? load(failed) : refresh()
  const loadMore = async () => {
    if (hasMore.value) await load({ direction: order.value, view: firstView('scroll'), offset: rows.value.length })
  }
  const sort = (direction: Order) => load({ direction, view: firstView(view.value.mode), offset: 0 })
  function setMode(mode: ResultView['mode']) {
    if (task.value?.status !== 'done' || !task.value.request.with_docs || view.value.mode === mode) return
    return load({ direction: order.value, view: firstView(mode), offset: 0 })
  }
  function goToPage(page: number) {
    if (view.value.mode !== 'pages' || page === view.value.page && !pageError.value) return
    const position = pagePosition(page, pageSize, pages.value)
    if (position) return load({ direction: order.value, view: { mode: 'pages', page }, offset: position.offset })
  }

  function onVisibilityChange() {
    clearTimeout(pollTimer)
    if (!document.hidden && !loading.value && task.value && !error.value) void refresh(true)
  }
  if (typeof document !== 'undefined') document.addEventListener('visibilitychange', onVisibilityChange)
  watch([id, user, () => useSeqUi().config.apiUrl, () => useSeqUi().http], () => {
    clear()
    void refresh()
  }, { immediate: true, flush: 'sync' })
  onScopeDispose(() => {
    disposed = true
    if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', onVisibilityChange)
    clear()
  })

  const pagination = { view, displayedPage, pageSize, totalPages: pages, pageError, isChangingPage, setMode, goToPage }
  return { task, rows, counts, order, loading, error, warning, hasMore, showLoadMore, appending, refreshing, refresh: () => refresh(), retry, loadMore, sort, pagination, compare }
}
