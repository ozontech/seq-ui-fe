import { type Ref } from "vue"
import type { IntervalState } from "./use-interval"
import { getClosestPrettyTime } from "#seq-ui/helpers/closest-pretty-time"
import type { Histogram } from "#seq-ui/types/shared"
import { useAsyncState } from "@vueuse/core"
import { getApi } from "#seq-ui/api/client"
import { useRouteQuery } from "@vueuse/router"

const defaultHistogram = (): Histogram => ({
  x: [],
  _x: [],
  y: [],
})

const BARS_COUNT = 30

export type HistogramState = ReturnType<typeof useHistogram>

export const useHistogram = (
  interval: IntervalState,
  query: Ref<string>
) => {
  const api = getApi()

  const visible = useRouteQuery<'true' | undefined, boolean>('histogram', undefined, {
    transform: {
      get: (query) => query === 'true',
      set: (value) => value === false ? undefined: 'true'
    }
  })

  const changeVisibility = (state: boolean) => {
    visible.value = state
  }

  const { state, isLoading, execute } = useAsyncState(() => {
    const { from, to } = interval.toDates()
    const [ms, prettyStr] = getClosestPrettyTime({ from, to, count: BARS_COUNT })

    return api.seqUiServer.fetchHistogram({
      query: query.value,
      from,
      to,
      interval: prettyStr,
      intervalMs: ms,
    })
  }, defaultHistogram(), { immediate: false })

  const fetchHistogram = () => {
    if (visible.value) {
      execute()
    }
  }

  const addHistogram = () => {
    if (visible.value) {
      return
    }

    changeVisibility(true)

    if (state.value.x.length === 0) {
      fetchHistogram()
    }
  }

  return {
    visible,
    changeVisibility,
    isLoading,
    state,
    fetchHistogram,
    addHistogram,
  }
}
