import { ref, shallowRef, type Ref } from 'vue'
import { getClosestPrettyTime } from '#seq-ui/helpers/closest-pretty-time'
import type { Histogram } from '#seq-ui/types/shared'
import { getApi } from '#seq-ui/api/client'
import type { SearchRun } from './search/search-state'

const defaultHistogram = (): Histogram => ({ x: [], _x: [], y: [] })

export const histogramInterval = ({ from, to }: Pick<SearchRun, 'from' | 'to'>) =>
  getClosestPrettyTime({ from, to, count: 30 })

export type HistogramState = ReturnType<typeof useHistogram>

export const useHistogram = (run: Ref<SearchRun | null>) => {
  const visible = ref(false)
  const state = shallowRef(defaultHistogram())
  const isLoading = ref(false)
  const error = ref(false)
  let revision = 0

  function clear() {
    revision++
    state.value = defaultHistogram()
    isLoading.value = false
    error.value = false
  }

  async function fetchHistogram() {
    const current = run.value
    if (!current || !visible.value) return
    const request = ++revision
    isLoading.value = true
    error.value = false
    const [intervalMs, interval] = histogramInterval(current)
    try {
      const result = await getApi().seqUiServer.fetchHistogram({
        query: current.spec.expression,
        from: current.from,
        to: current.to,
        interval,
        intervalMs,
      })
      if (request === revision) state.value = result
    } catch {
      if (request === revision) error.value = true
    } finally {
      if (request === revision) isLoading.value = false
    }
  }

  function changeVisibility(value: boolean) {
    if (visible.value === value) return
    visible.value = value
    if (value) void fetchHistogram()
    else clear()
  }

  return {
    visible, changeVisibility, isLoading, state, error, clear, fetchHistogram,
    addHistogram: () => changeVisibility(true),
  }
}
