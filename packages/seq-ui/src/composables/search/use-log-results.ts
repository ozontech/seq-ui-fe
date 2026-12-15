import { computed, ref, shallowRef } from 'vue'
import { SeqapiV1ErrorCodeDto as Code } from '#seq-ui/api/generated/seq-ui-server'
import type { FetchMessagesNormalizedData } from '#seq-ui/api/services/seq-ui-server'
import { DEFAULT_LIMIT } from '#seq-ui/constants/search'
import type { Message } from '#seq-ui/types/messages'
import type { Histogram, SortDirection } from '#seq-ui/types/shared'
import { histogramInterval, type useHistogram } from '../use-histogram'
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
  const hasMore = ref(false)
  const error = ref<string>()
  const loadMoreError = ref<string>()
  const warning = ref<string>()
  let pending: AbortController | undefined

  function reset() {
    pending?.abort()
    pending = undefined
    phase.value = 'idle'
    data.value = []
    total.value = undefined
    error.value = undefined
    loadMoreError.value = undefined
    warning.value = undefined
    isLoadingMore.value = false
    hasMore.value = false
  }

  async function fetchRows(append: boolean) {
    const current = active.value
    if (!current || pending) return
    const { run, client } = current
    const request = new AbortController()
    pending = request
    // Sorting replaces the row request within a run. Even a client ignoring
    // AbortSignal must not commit an older response or clear a newer spinner.
    const isCurrent = () => current === active.value && pending === request && !request.signal.aborted
    const fail = (message: string) => {
      if (append) loadMoreError.value = message
      else {
        error.value = message
        phase.value = 'error'
      }
    }

    if (append) {
      isLoadingMore.value = true
      loadMoreError.value = undefined
    } else {
      phase.value = 'loading'
      error.value = undefined
    }

    const embedded = !append && histogram.beginEmbedded()
    let buckets: Histogram | undefined
    try {
      const response = await client.fetchMessages({
        query: run.requestQuery,
        from: run.from,
        to: run.to,
        offset: data.value.length,
        limit: DEFAULT_LIMIT,
        order: timeDirection.value,
        interval: embedded ? histogramInterval(run)[1] : undefined,
      }, request.signal)
      if (!isCurrent()) return
      const status = responseStatus(response)
      if (status.failure) {
        fail(status.failure)
        return
      }

      if (status.warning) warning.value = status.warning
      if (Number.isFinite(response.total)) total.value = response.total
      // Only committed rows advance the offset. Some servers omit the total.
      data.value = data.value.concat(response.events)
      hasMore.value = response.events.length === DEFAULT_LIMIT
      phase.value = data.value.length ? 'ready' : 'empty'
      buckets = response.histogram
    } catch {
      if (isCurrent()) fail('Could not load logs.')
    } finally {
      if (isCurrent()) {
        pending = undefined
        isLoadingMore.value = false
        if (embedded) histogram.finishEmbedded(buckets)
      }
    }
  }

  function reload() {
    reset()
    return fetchRows(false)
  }

  function setTimeDirection(direction: SortDirection) {
    if (direction === timeDirection.value) return
    timeDirection.value = direction
    void reload()
  }

  async function loadMore() {
    if (hasMore.value && !loadMoreError.value) await fetchRows(true)
  }

  async function retry() {
    if (phase.value === 'error') await fetchRows(false)
    else if (loadMoreError.value) await fetchRows(true)
  }

  return {
    reset, reload,
    results: {
      phase, data, total, timeDirection, isLoading, isLoadingMore, hasMore, error, loadMoreError,
      warning, setTimeDirection, loadMore, retry,
    },
  }
}
