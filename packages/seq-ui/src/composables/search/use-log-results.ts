import { onScopeDispose, ref, shallowRef, type Ref } from 'vue'
import { getApi } from '#seq-ui/api/client'
import { DEFAULT_LIMIT } from '#seq-ui/constants/search'
import type { Message } from '#seq-ui/types/messages'
import type { SortDirection } from '#seq-ui/types/shared'
import { histogramInterval, type HistogramState } from '../use-histogram'
import type { SearchRun } from './search-state'

export function useLogResults(run: Ref<SearchRun | null>, histogram: HistogramState) {
  const data = shallowRef<Message[]>([])
  const timeDirection = ref<SortDirection>('desc')
  const isLoading = ref(false)
  const hasMore = ref(false)
  const error = ref<string>()
  const warning = ref<string>()
  let pending: AbortController | undefined
  onScopeDispose(() => pending?.abort())

  function reset() {
    pending?.abort()
    data.value = []
    error.value = undefined
    warning.value = undefined
    isLoading.value = false
    hasMore.value = false
  }

  async function fetchRows(includeHistogram: boolean) {
    const current = run.value
    if (!current || isLoading.value) return
    const controller = new AbortController()
    pending = controller
    isLoading.value = true
    error.value = undefined
    if (includeHistogram) histogram.isLoading.value = true
    try {
      const response = await getApi().seqUiServer.fetchMessages({
        query: current.spec.expression,
        from: current.from,
        to: current.to,
        offset: data.value.length,
        limit: DEFAULT_LIMIT,
        order: timeDirection.value,
        interval: includeHistogram ? histogramInterval(current)[1] : undefined,
      }, controller.signal)
      if (controller.signal.aborted) return
      if (response.partialResponse) {
        warning.value = response.error?.message || 'Only partial results are available.'
      } else if (response.error?.message) {
        error.value = response.error.message
        return
      }
      data.value = data.value.concat(response.events)
      hasMore.value = response.events.length === DEFAULT_LIMIT
      if (includeHistogram && histogram.visible.value) histogram.state.value = response.histogram
    } catch {
      if (!controller.signal.aborted) error.value = 'Could not load logs.'
    } finally {
      if (!controller.signal.aborted) {
        isLoading.value = false
        if (includeHistogram) histogram.isLoading.value = false
      }
    }
  }

  function reload() {
    reset()
    return fetchRows(histogram.visible.value)
  }

  function setTimeDirection(direction: SortDirection) {
    if (direction === timeDirection.value) return
    timeDirection.value = direction
    reset()
    void fetchRows(histogram.isLoading.value && histogram.visible.value)
  }

  async function loadMore() {
    if (hasMore.value && !error.value) await fetchRows(false)
  }

  const retry = () => fetchRows(!data.value.length && histogram.visible.value)

  return { data, timeDirection, isLoading, error, warning, reset, reload, setTimeDirection, loadMore, retry }
}
