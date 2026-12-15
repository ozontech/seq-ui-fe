import { computed, onScopeDispose, ref, shallowRef, toValue, watch, type MaybeRefOrGetter } from 'vue'
import { isEqual } from 'lodash'
import { storeToRefs } from 'pinia'

import { searchPageSize } from '#seq-ui/api/search-limits'
import { getApi } from '#seq-ui/api/client'
import { useSeqUi } from '#seq-ui/adapters'
import { useTokensStore } from '#seq-ui/stores/tokens'
import { useProfileStore } from '#seq-ui/stores/profile'
import { SeqapiV1AggregationFuncDto } from '#seq-ui/api/generated/seq-ui-server'
import { defaultFrom } from '#seq-ui/constants/search'
import type { EditToQueryOptions } from '#seq-ui/types/input'
import type { Duration } from '#seq-ui/types/duration'
import { useAggregations } from '../aggregations'
import { useInterval } from '../use-interval'
import { useHistogram } from '../use-histogram'
import { parseRange, resolveRange, toDuration, toRange } from './range'
import { useLogColumns } from './use-log-columns'
import { useLogResults } from './use-log-results'
import type { SearchClient, SearchExecution, SearchNavigation, SearchSpec, WidgetConfig } from './search-state'

export type LogSearch = ReturnType<typeof useLogSearch>

export type LogSearchOptions = {
  navigation?: SearchNavigation
  getClient?: () => SearchClient
  // Set to null while the host is switching to a new source or session.
  contextKey?: MaybeRefOrGetter<string | null>
  columnStorageKey?: string
  now?: () => number
}

export function useLogSearch({
  navigation,
  getClient = () => getApi().seqUiServer,
  contextKey,
  columnStorageKey,
  now = Date.now,
}: LogSearchOptions = {}) {
  const { keywords: keywordList } = storeToRefs(useTokensStore())
  const { pinned } = storeToRefs(useProfileStore())
  const keywords = computed(() => keywordList.value.map(({ name }) => name || ''))
  const functions = Object.values(SeqapiV1AggregationFuncDto)

  const draft = ref('')
  const picker = useInterval()
  const columns = useLogColumns(columnStorageKey)
  const applied = shallowRef<SearchSpec | null>(null)
  const active = shallowRef<SearchExecution | null>(null)
  const run = computed(() => active.value?.run ?? null)
  const histogram = useHistogram(active)
  const aggregations = useAggregations(active)
  const { results, reset, reload } = useLogResults(active, histogram)
  const waitingForContext = computed(() => !!applied.value && !run.value)
  const widgets = computed<WidgetConfig>(() => ({
    histogram: histogram.visible.value,
    aggregations: aggregations.controls.aggregations.value,
  }))

  function setQuery(value: string) {
    draft.value = value
  }

  function editQuery({ type, key, value }: EditToQueryOptions) {
    const escaped = value.replace(/[\t\r\n]/g, '').replace(/["\\]/g, '\\$&')
    const clause = `${type === 'exclude' ? 'NOT ' : ''}${key}:"${escaped}"`
    const text = draft.value.trim()
    const base = /\bOR\b/i.test(text) ? `(${text})` : text
    setQuery(base ? `${base} AND ${clause}` : clause)
  }

  let disposed = false
  let runId = 0
  let contextId = 0
  let lifetime: AbortController | undefined

  function restart(spec: SearchSpec | null) {
    lifetime?.abort()
    histogram.clear()
    const key = toValue(contextKey)
    if (!spec || key === null) {
      active.value = null
      reset()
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
    const client = getClient()
    active.value = { run: snapshot, client, pageSize: searchPageSize(client, key), signal: lifetime.signal }
    void reload()
    void aggregations.controls.fetchAggregations()
  }

  function apply(spec: SearchSpec | null) {
    applied.value = spec && Object.freeze({
      expression: spec.expression,
      range: Object.freeze({ ...spec.range }),
    })
    restart(applied.value)
  }

  onScopeDispose(() => {
    disposed = true
    restart(null)
  })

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

  function submitSpec({ expression, range }: SearchSpec) {
    if (disposed) return
    setQuery(expression)
    const spec = { expression, range: parseRange(String(range.from), String(range.to)) }
    // A changed URL starts the search only after navigation succeeds.
    if (navigation && !isEqual(spec, applied.value)) {
      return navigation.push(spec, widgets.value)
    }
    picker.setInterval(toDuration(spec.range.from), toDuration(spec.range.to))
    apply(spec)
  }

  function submitSearch(expression = draft.value) {
    return submitSpec({ expression, range: toRange(picker.from.value, picker.to.value) })
  }

  const interval = {
    ...picker,
    setInterval(from: Duration = defaultFrom(), to: Duration = {}) {
      if (applied.value) submitSpec({ expression: draft.value, range: toRange(from, to) })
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
      if (newAggregations) void aggregations.setAggregations(config.aggregations, !newSearch)
      if (newSearch) {
        histogram.visible.value = config.histogram
        setQuery(expression ?? '')
        picker.setInterval(toDuration(range.from), toDuration(range.to))
        apply(expression === null ? null : { expression, range })
      } else {
        histogram.controls.changeVisibility(config.histogram)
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
    keywords, functions, pinned, columns, interval, widgets, results,
    draft: computed(() => draft.value),
    applied: computed(() => applied.value),
    run, waitingForContext, setQuery, editQuery, submitSearch, submitSpec,
    histogram: histogram.controls,
    aggregations: aggregations.controls,
  }
}
