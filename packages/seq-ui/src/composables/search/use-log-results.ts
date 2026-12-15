import { computed, ref, shallowRef } from 'vue'
import { SeqapiV1ErrorCodeDto as Code } from '#seq-ui/api/generated/seq-ui-server'
import type { FetchMessagesNormalizedData } from '#seq-ui/api/services/seq-ui-server'
import type { Message } from '#seq-ui/types/messages'
import type { Histogram, SortDirection } from '#seq-ui/types/shared'
import { histogramInterval, type useHistogram } from '../use-histogram'
import { scrollBatch, type ScrollPosition } from '#seq-ui/helpers/log-pagination'
import type { ActiveSearch, SearchPhase } from './search-state'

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

export function useLogResults(active: ActiveSearch, histogram: ReturnType<typeof useHistogram>) {
  const phase = ref<SearchPhase>('idle')
  const data = shallowRef<Message[]>([])
  const total = ref<number>()
  const timeDirection = ref<SortDirection>('desc')
  const isLoading = computed(() => phase.value === 'loading')
  const isLoadingMore = ref(false)
  const position = shallowRef<ScrollPosition>({ kind: 'start' })
  const hasMore = computed(() => position.value.kind === 'more')
  const committedIds = new Set<string>()
  let committed: Message[] = []
  const error = ref<string>()
  const loadMoreError = ref<string>()
  const warning = computed(() => position.value.kind === 'paused' ? position.value.warning : undefined)
  let pending: AbortController | undefined

  function reset() {
    pending?.abort()
    pending = undefined
    phase.value = 'idle'
    committed = []
    committedIds.clear()
    data.value = committed
    position.value = { kind: 'start' }
    total.value = undefined
    error.value = undefined
    loadMoreError.value = undefined
    isLoadingMore.value = false
  }

  async function fetchRows() {
    const current = active.value
    const start = position.value
    if (!current || pending || start.kind === 'end') return
    const { run, client } = current
    const initial = start.kind === 'start'
    const offsetId = initial ? undefined : start.offsetId
    const order = timeDirection.value
    const request = new AbortController()
    pending = request
    // Sorting replaces the row request within a run. Even a client ignoring
    // AbortSignal must not commit an older response or clear a newer spinner.
    const isCurrent = () => current === active.value && pending === request && !request.signal.aborted
    const fail = (message: string) => {
      if (!initial) loadMoreError.value = message
      else {
        error.value = message
        phase.value = 'error'
      }
    }

    if (!initial) {
      isLoadingMore.value = true
      loadMoreError.value = undefined
    } else {
      phase.value = 'loading'
      error.value = undefined
    }

    const embedded = offsetId === undefined && histogram.beginEmbedded()
    let partial = false
    let buckets: Histogram | undefined
    try {
      const limit = await current.pageSize
      if (!isCurrent()) return
      const response = await client.fetchMessages({
        query: run.requestQuery,
        from: run.from,
        to: run.to,
        ...(offsetId === undefined ? {} : { offsetId }),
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
      const batch = scrollBatch(response.events, limit, committedIds, offsetId, status.warning)
      // Retry replaces the unconfirmed tail, never the successful prefix.
      data.value = batch.rows.length ? committed.concat(batch.rows) : committed
      position.value = batch.position
      if (batch.position.kind !== 'paused') {
        committed = data.value
        for (const row of batch.rows) if (row._id) committedIds.add(row._id)
      }
      phase.value = data.value.length ? 'ready' : 'empty'
      buckets = response.histogram
    } catch {
      if (isCurrent()) fail('Could not load logs.')
    } finally {
      if (isCurrent()) {
        pending = undefined
        isLoadingMore.value = false
        if (embedded) histogram.finishEmbedded(buckets, partial)
      }
    }
  }

  function reload() {
    reset()
    return fetchRows()
  }

  function setTimeDirection(direction: SortDirection) {
    if (direction === timeDirection.value) return
    timeDirection.value = direction
    void reload()
  }

  async function loadMore() {
    if (hasMore.value && !loadMoreError.value) await fetchRows()
  }

  async function retry() {
    if (phase.value === 'error' || loadMoreError.value || position.value.kind === 'paused') {
      await fetchRows()
    }
  }

  return {
    reset, reload,
    results: {
      phase, data, total, timeDirection, isLoading, isLoadingMore, hasMore, error, loadMoreError,
      warning, setTimeDirection, loadMore, retry,
    },
  }
}
