import { computed, ref, shallowRef, watch } from 'vue'
import { cloneDeep, isEqual } from 'lodash'
import { storeToRefs } from 'pinia'

import { useTokensStore } from '#seq-ui/stores/tokens'
import { useProfileStore } from '#seq-ui/stores/profile'
import { SeqapiV1AggregationFuncDto } from '#seq-ui/api/generated/seq-ui-server'
import { defaultFrom } from '#seq-ui/constants/search'
import type { Duration } from '#seq-ui/types/duration'
import { useAggregations } from '../aggregations'
import { useInterval } from '../use-interval'
import { useHistogram } from '../use-histogram'
import { resolveRange, toDuration, toRange } from './range'
import { useLogResults } from './use-log-results'
import { aggregationConfig } from './widget-config'
import type { SearchNavigation, SearchRun, SearchSpec, WidgetConfig } from './search-state'

export type LogSearch = ReturnType<typeof useLogSearch>

export function useLogSearch({ navigation }: { navigation?: SearchNavigation } = {}) {
  const { keywords: keywordList } = storeToRefs(useTokensStore())
  const { pinned } = storeToRefs(useProfileStore())
  const keywords = computed(() => keywordList.value.map(({ name }) => name || ''))
  const functions = Object.values(SeqapiV1AggregationFuncDto)

  const draft = ref('')
  const picker = useInterval()
  const run = shallowRef<SearchRun | null>(null)
  const histogram = useHistogram(run)
  const aggregations = useAggregations(run)
  const results = useLogResults(run, histogram)
  const widgets = computed<WidgetConfig>(() => ({
    histogram: histogram.visible.value,
    aggregations: aggregations.filteredAggregations.value.flatMap(ag => aggregationConfig(ag) ?? []),
  }))

  function setQuery(value: string) {
    draft.value = value
  }

  function apply(spec: SearchSpec | null) {
    histogram.clear()
    if (!spec) {
      run.value = null
      results.reset()
      aggregations.clearAggregationsData()
      return
    }
    run.value = { spec, ...resolveRange(spec.range) }
    void results.reload()
    void aggregations.fetchAggregations()
  }

  function submit(expression: string, from: Duration, to: Duration) {
    setQuery(expression)
    const spec = { expression, range: toRange(from, to) }
    // A changed URL starts the search only after navigation succeeds.
    if (navigation && !isEqual(spec, run.value?.spec)) {
      return navigation.push(spec, widgets.value)
    }
    picker.setInterval(toDuration(spec.range.from), toDuration(spec.range.to))
    apply(spec)
  }

  function submitSearch(expression = draft.value) {
    return submit(expression, picker.from.value, picker.to.value)
  }

  const interval = {
    ...picker,
    setInterval(from: Duration = defaultFrom(), to: Duration = {}) {
      if (run.value) submit(draft.value, from, to)
      else picker.setInterval(from, to)
    },
    toDates() {
      const current = run.value
      return current ? { from: current.from, to: current.to } : picker.toDates()
    },
  }

  if (navigation) {
    watch(navigation.current, (next, previous) => {
      if (!next || isEqual(next, previous)) return
      const { expression, range, widgets: config } = next
      const newSearch = expression !== previous?.expression || !isEqual(range, previous?.range)
      const newAggregations = !isEqual(config.aggregations, widgets.value.aggregations)
      if (newAggregations) aggregations.setAggregations(cloneDeep(config.aggregations))
      if (newSearch) {
        histogram.visible.value = config.histogram
        setQuery(expression ?? '')
        picker.setInterval(toDuration(range.from), toDuration(range.to))
        apply(expression === null ? null : { expression, range })
      } else {
        histogram.changeVisibility(config.histogram)
        if (newAggregations) void aggregations.fetchAggregations()
      }
    }, { immediate: true })

    watch(widgets, (config) => {
      const current = navigation.current.value
      if (run.value && current && !isEqual(config, current.widgets)) {
        navigation.replaceWidgets(config)
      }
    })
  }

  return {
    keywords, functions, pinned, draft, run, interval, histogram, aggregations,
    setQuery, submitSearch, results,
  }
}
