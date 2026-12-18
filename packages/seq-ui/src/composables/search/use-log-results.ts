import { computed, ref, shallowRef } from 'vue'
import { SeqapiV1ErrorCodeDto as Code } from '#seq-ui/api/generated/seq-ui-server'
import type { FetchMessagesNormalizedData } from '#seq-ui/api/services/seq-ui-server'
import type { Message } from '#seq-ui/types/messages'
import type { Histogram, SortDirection } from '#seq-ui/types/shared'
import { histogramInterval, type useHistogram } from '../use-histogram'
import { DEFAULT_LIMIT } from '#seq-ui/constants/search'
import { firstView, pagePosition, scrollBatch, totalPages, type ScrollPosition } from '#seq-ui/helpers/log-pagination'
import type { ActiveSearch, PaginationState, ResultLocation, ResultView, SearchPhase } from './search-state'

function responseStatus({ partialResponse, error }: FetchMessagesNormalizedData) {
  if (partialResponse || error?.code === Code.AecPartialResponse) {
    return { warning: error?.message || 'Only partial results are available.' }
  }
  if (!error || error.code === Code.AecNo) return {}
  if (error.code === Code.AecQueryTooHeavy || error.code === Code.AecTooManyFractionsHit) {
    return { failure: error.message || 'The search is too large. Try a shorter time range.' }
  }
  if (error.code || error.message) return { failure: error.message || 'Could not load logs.' }
  return {}
}

export function useLogResults(
  active: ActiveSearch,
  histogram: ReturnType<typeof useHistogram>,
  onNavigate?: (target: ResultLocation) => void,
) {
  const navigate = onNavigate ?? show
  const phase = ref<SearchPhase>('idle')
  const data = shallowRef<Message[]>([])
  const total = ref<number>()
  const timeDirection = ref<SortDirection>('desc')
  const view = shallowRef<ResultView>({ mode: 'scroll' })
  const displayed = shallowRef<ResultView>()
  const size = ref<number>(DEFAULT_LIMIT)
  const pages = computed(() => totalPages(total.value, size.value))
  const changing = ref(false)
  const pageError = ref<string>()
  const isLoading = computed(() => phase.value === 'loading')
  const isLoadingMore = ref(false)
  const position = shallowRef<ScrollPosition>({ kind: 'start' })
  const hasMore = computed(() => view.value.mode === 'scroll' && displayed.value?.mode === 'scroll'
    && !changing.value && !pageError.value && position.value.kind === 'more')
  const committedIds = new Set<string>()
  let committed: Message[] = []
  const error = ref<string>()
  const loadMoreError = ref<string>()
  const warning = ref<string>()
  let pending: AbortController | undefined

  function cancel() {
    pending?.abort()
    pending = undefined
    changing.value = false
    pageError.value = undefined
    isLoadingMore.value = false
    loadMoreError.value = undefined
    error.value = undefined
  }

  function clearScroll() {
    committed = []
    committedIds.clear()
    position.value = { kind: 'start' }
  }

  function reset() {
    cancel()
    clearScroll()
    displayed.value = undefined
    phase.value = 'idle'
    data.value = []
    view.value = { mode: 'scroll' }
    total.value = undefined
    warning.value = undefined
  }

  function acceptPage(response: FetchMessagesNormalizedData, offset: number, partial?: string) {
    const count = total.value ?? response.total
    const reliable = !partial && count !== undefined && Number.isSafeInteger(count) && count >= 0
      && response.events.length === Math.min(size.value, Math.max(0, count - offset))
    total.value = reliable ? count : undefined
    warning.value = partial || (reliable ? undefined : 'The total number of logs is unavailable.')
    data.value = response.events
    clearScroll()
  }

  function acceptScroll(response: FetchMessagesNormalizedData, offsetId?: string, partial?: string) {
    if (!offsetId) clearScroll()
    const batch = scrollBatch(response.events, size.value, committedIds, offsetId, partial)
    data.value = batch.rows.length ? committed.concat(batch.rows) : committed
    position.value = batch.position
    warning.value = batch.position.kind === 'paused' ? batch.position.warning : undefined
    if (batch.position.kind !== 'paused') {
      committed = data.value
      for (const row of batch.rows) if (row._id) committedIds.add(row._id)
    }
    total.value = undefined
  }

  async function fetchRows(append = false) {
    const current = active.value
    if (!current || pending) return
    const { run, client } = current
    const target = view.value
    const start = position.value
    const offsetId = append && 'offsetId' in start ? start.offsetId : undefined
    const order = timeDirection.value
    const replacing = !append && !!displayed.value
    const request = new AbortController()
    pending = request
    const isCurrent = () => current === active.value && pending === request && !request.signal.aborted
    const fail = (message: string) => {
      if (append) loadMoreError.value = message
      else if (replacing) pageError.value = message
      else {
        error.value = message
        phase.value = 'error'
      }
    }

    if (append) isLoadingMore.value = true
    else if (replacing) changing.value = true
    else phase.value = 'loading'
    loadMoreError.value = pageError.value = error.value = undefined

    const embedded = offsetId === undefined && histogram.beginEmbedded()
    let partial = false
    let buckets: Histogram | undefined
    try {
      const limit = await current.pageSize
      if (!isCurrent()) return
      size.value = limit
      const page = target.mode === 'pages' ? pagePosition(target.page, limit, pages.value) : undefined
      if (target.mode === 'pages' && !page) {
        // A deep link can overflow int32 only after the actual server limit is known.
        fail('The requested page is out of range.')
        navigate({ view: { mode: 'scroll' }, order })
        return
      }
      const response = await client.fetchMessages({
        query: run.requestQuery,
        from: run.from,
        to: run.to,
        ...(page ?? (offsetId === undefined ? {} : { offsetId })),
        limit,
        order,
        interval: embedded ? histogramInterval(run)[1] : undefined,
      }, request.signal)
      if (!isCurrent()) return
      const status = responseStatus(response)
      if (status.failure) {
        fail(status.failure)
        return
      }
      partial = !!status.warning
      if (page) acceptPage(response, page.offset, status.warning)
      else acceptScroll(response, offsetId, status.warning)
      displayed.value = target
      phase.value = data.value.length ? 'ready' : 'empty'
      buckets = response.histogram
    } catch {
      if (isCurrent()) fail('Could not load logs.')
    } finally {
      if (isCurrent()) {
        pending = undefined
        changing.value = isLoadingMore.value = false
        if (embedded) histogram.finishEmbedded(buckets, partial)
      }
    }
  }

  function reload(target: ResultLocation = { view: firstView(view.value.mode), order: timeDirection.value }) {
    reset()
    view.value = target.view
    timeDirection.value = target.order
    return fetchRows()
  }

  // This is the only entry for confirmed changes within a run. Replacing
  // rows preserves the previous result until the target is committed.
  function show(target: ResultLocation) {
    if (target.order !== timeDirection.value) {
      const known = total.value
      reset()
      if (target.view.mode === 'pages') total.value = known
      timeDirection.value = target.order
    } else cancel()
    view.value = target.view
    const previous = displayed.value
    if (previous?.mode === 'pages' && target.view.mode === 'pages' && previous.page === target.view.page) return
    if (previous?.mode === 'scroll' && target.view.mode === 'scroll') return
    return fetchRows()
  }

  function setTimeDirection(order: SortDirection) {
    if (order !== timeDirection.value) navigate({ view: firstView(view.value.mode), order })
  }

  const pagination: PaginationState = {
    view: computed(() => view.value),
    displayedPage: computed(() => displayed.value?.mode === 'pages' ? displayed.value.page : null),
    pageSize: computed(() => size.value),
    totalPages: pages,
    isChangingPage: computed(() => changing.value),
    pageError: computed(() => pageError.value),
    setMode(mode) {
      if (mode !== view.value.mode) navigate({ view: firstView(mode), order: timeDirection.value })
    },
    goToPage(page) {
      if (view.value.mode !== 'pages' || page === view.value.page || !pagePosition(page, size.value, pages.value)) return
      navigate({ view: { mode: 'pages', page }, order: timeDirection.value })
    },
  }

  async function loadMore() {
    if (hasMore.value && !loadMoreError.value) await fetchRows(true)
  }

  async function retry() {
    if (phase.value === 'error' || pageError.value || (view.value.mode === 'pages' && warning.value)) {
      await fetchRows()
    } else if (loadMoreError.value || position.value.kind === 'paused') await fetchRows(true)
  }

  return {
    reset, reload, show,
    results: {
      phase, data, total, timeDirection, isLoading, isLoadingMore, hasMore, error, loadMoreError,
      warning, setTimeDirection, loadMore, retry, pagination,
    },
  }
}
