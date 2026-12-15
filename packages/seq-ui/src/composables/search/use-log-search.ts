import { computed, onScopeDispose, ref, shallowRef, toValue, watch, type MaybeRefOrGetter } from 'vue'
import { cloneDeep, isEqual } from 'lodash'
import { storeToRefs } from 'pinia'

import { getApi } from '#seq-ui/api/client'
import { useSeqUi } from '#seq-ui/adapters'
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
import type { SearchClient, SearchExecution, SearchNavigation, SearchSpec, WidgetConfig } from './search-state'

export type LogSearch = ReturnType<typeof useLogSearch>

export type LogSearchOptions = {
  navigation?: SearchNavigation
  getClient?: () => SearchClient
  // Set to null while the host is switching to a new source or session.
  contextKey?: MaybeRefOrGetter<string | null>
  now?: () => number
}

export function useLogSearch({
  navigation,
  getClient = () => getApi().seqUiServer,
  contextKey,
  now = Date.now,
}: LogSearchOptions = {}) {
  const { keywords: keywordList } = storeToRefs(useTokensStore())
  const { pinned } = storeToRefs(useProfileStore())
  const keywords = computed(() => keywordList.value.map(({ name }) => name || ''))
  const functions = Object.values(SeqapiV1AggregationFuncDto)

  const draft = ref('')
  const picker = useInterval()
  const applied = shallowRef<SearchSpec | null>(null)
  const active = shallowRef<SearchExecution | null>(null)
  const run = computed(() => active.value?.run ?? null)
  const histogram = useHistogram(active)
  const aggregations = useAggregations(active)
  const results = useLogResults(active, histogram)
  const waitingForContext = computed(() => !!applied.value && !run.value)
  const widgets = computed<WidgetConfig>(() => ({
    histogram: histogram.visible.value,
    aggregations: aggregations.filteredAggregations.value.flatMap(ag => aggregationConfig(ag) ?? []),
  }))

  function setQuery(value: string) {
    draft.value = value
  }

  let runId = 0
  let contextId = 0
  let lifetime: AbortController | undefined

  function restart(spec: SearchSpec | null) {
    lifetime?.abort()
    histogram.clear()
    const key = toValue(contextKey)
    if (!spec || key === null) {
      active.value = null
      results.reset()
      aggregations.clearAggregationsData()
      return
    }

    const startedAt = now()
    const snapshot = Object.freeze({
      id: ++runId,
      spec,
      requestQuery: spec.expression,
      startedAt,
      contextKey: key ?? String(contextId),
      ...resolveRange(spec.range, startedAt),
    })
    lifetime = new AbortController()
    active.value = { run: snapshot, client: getClient(), signal: lifetime.signal }
    void results.reload()
    void aggregations.fetchAggregations()
  }

  function apply(spec: SearchSpec | null) {
    applied.value = spec && Object.freeze({
      expression: spec.expression,
      range: Object.freeze({ ...spec.range }),
    })
    restart(applied.value)
  }

  onScopeDispose(() => restart(null))

  // Never reuse a previous user's rows, cursor or client in the next context.
  watch([
    () => toValue(contextKey),
    () => useSeqUi().auth.user.value?.name,
    () => useSeqUi().config.apiUrl,
    () => useSeqUi().http,
  ], () => {
    contextId++
    restart(applied.value)
  })

  function submit(expression: string, from: Duration, to: Duration) {
    setQuery(expression)
    const spec = { expression, range: toRange(from, to) }
    // A changed URL starts the search only after navigation succeeds.
    if (navigation && !isEqual(spec, applied.value)) {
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
      if (applied.value) submit(draft.value, from, to)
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
      if (applied.value && current && !isEqual(config, current.widgets)) {
        navigation.replaceWidgets(config)
      }
    })
  }

  return {
    keywords, functions, pinned, draft, run, waitingForContext, interval, histogram, aggregations,
    setQuery, submitSearch, results,
  }
}
