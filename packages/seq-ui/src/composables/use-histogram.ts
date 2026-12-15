import { computed, ref, shallowRef } from 'vue'
import { getClosestPrettyTime } from '#seq-ui/helpers/closest-pretty-time'
import type { Histogram } from '#seq-ui/types/shared'
import type { ActiveSearch, SearchRun } from './search/search-state'

const defaultHistogram = (): Histogram => ({ x: [], _x: [], y: [] })

export const histogramInterval = ({ from, to }: Pick<SearchRun, 'from' | 'to'>) =>
  getClosestPrettyTime({ from, to, count: 30 })

export type HistogramState = ReturnType<typeof useHistogram>['controls']

export const useHistogram = (active: ActiveSearch) => {
  const visible = ref(false)
  const state = shallowRef(defaultHistogram())
  const phase = ref<'idle' | 'embedded' | 'separate' | 'ready' | 'error'>('idle')
  const isLoading = computed(() => phase.value === 'embedded' || phase.value === 'separate')
  const error = computed(() => phase.value === 'error')
  let pending: AbortController | undefined

  function clear() {
    pending?.abort()
    pending = undefined
    state.value = defaultHistogram()
    phase.value = 'idle'
  }

  // A replacement row request inherits an unfinished embedded histogram.
  // Sorting must leave an independent request or an existing chart alone.
  function beginEmbedded() {
    if (!visible.value || (phase.value !== 'idle' && phase.value !== 'embedded')) return false
    phase.value = 'embedded'
    return true
  }

  function finishEmbedded(data?: Histogram, partial = false) {
    if (phase.value !== 'embedded') return
    if (data) state.value = data
    // Keep partial buckets visible, but allow retry of the initial request.
    phase.value = data && !partial ? 'ready' : 'idle'
  }

  async function fetchHistogram() {
    const current = active.value
    if (!current || !visible.value) return
    pending?.abort()
    const request = new AbortController()
    pending = request
    const { run, client } = current
    phase.value = 'separate'
    const [intervalMs, interval] = histogramInterval(run)
    try {
      const result = await client.fetchHistogram({
        query: run.requestQuery,
        from: run.from,
        to: run.to,
        interval,
        intervalMs,
      }, request.signal)
      if (pending !== request || current !== active.value) return
      state.value = result
      phase.value = 'ready'
    } catch {
      if (pending === request && current === active.value) phase.value = 'error'
    } finally {
      if (pending === request) pending = undefined
    }
  }

  function changeVisibility(value: boolean) {
    if (visible.value === value) return
    visible.value = value
    if (value) void fetchHistogram()
    else clear()
  }

  return {
    visible, clear, beginEmbedded, finishEmbedded,
    controls: {
      visible: computed(() => visible.value), changeVisibility, isLoading, state, error,
      fetchHistogram, addHistogram: () => changeVisibility(true),
    },
  }
}
