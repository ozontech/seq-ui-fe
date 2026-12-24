import { computed, onScopeDispose, ref, shallowRef, toValue, watch, type MaybeRefOrGetter } from 'vue'
import { isEqual } from 'lodash'
import { storeToRefs } from 'pinia'

import { firstView } from '#seq-ui/helpers/log-pagination'
import { withFieldCondition } from '#seq-ui/helpers/log-query'
import { aggregationBatchLimit, searchPageSize } from '#seq-ui/api/search-limits'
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
import { parseRange, resolveRange, toDuration, toRange, type TimeRange } from './range'
import { useLogColumns } from './use-log-columns'
import { useLogCompare } from './use-log-compare'
import { useLogExport } from './use-log-export'
import type { DelayedInput } from '../delayed/start'
import { useLogResults } from './use-log-results'
import type { ResultLocation, SearchClient, SearchExecution, SearchNavigation, SearchSpec, WidgetConfig } from './search-state'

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
  const { keywords: keywordList, textFieldsMap } = storeToRefs(useTokensStore())
  const { pinned } = storeToRefs(useProfileStore())
  const keywords = computed(() => keywordList.value.map(({ name }) => name || ''))
  const topValueFields = computed<ReadonlySet<string>>(() => new Set(Object.keys(textFieldsMap.value)))
  const functions = Object.values(SeqapiV1AggregationFuncDto)

  const draft = ref('')
  const picker = useInterval()
  const columns = useLogColumns(columnStorageKey, navigation)
  // Defer a direct comparison link until the initial source is available.
  // Later context switches must clear an existing pair before hiding its IDs.
  const compareReady = ref(toValue(contextKey) !== null)
  const compare = useLogCompare({
    ids: navigation && (() => compareReady.value ? navigation.current.value?.compare : undefined),
    replace: navigation?.replaceCompare,
    fetchLog: async (id, signal) => {
      const client = getClient()
      if (!client.fetchMessageById) throw new Error('This source cannot load logs by ID.')
      return client.fetchMessageById(id, signal)
    },
  })
  const applied = shallowRef<SearchSpec | null>(null)
  const active = shallowRef<SearchExecution | null>(null)
  const logExport = useLogExport(active, columns.selected)
  const run = computed(() => active.value?.run ?? null)
  const histogram = useHistogram(active)
  const aggregations = useAggregations(active)
  const { results, reset, reload, show } = useLogResults(active, histogram, changeResults)
  let selection: ResultLocation = { view: { mode: 'scroll' }, order: 'desc' }
  // Keep the relative preset for the next editor submission in scrolling mode.
  // While a window is fixed, the picker and its step buttons use the exact dates.
  const preset = shallowRef<TimeRange>()
  type Intent = { spec: SearchSpec; target: ResultLocation; preset?: TimeRange; launch: boolean }
  let pending: Intent | undefined
  const waitingForContext = computed(() => !!applied.value && !run.value)
  const widgets = computed<WidgetConfig>(() => ({
    histogram: histogram.visible.value,
    aggregations: aggregations.controls.aggregations.value,
  }))

  // All entry points share one snapshot. A draft can seed the dialog only
  // before the first run, never while a different result is on screen.
  function delayedInput(): DelayedInput {
    const current = run.value
    return {
      query: current?.requestQuery ?? draft.value,
      ...interval.toDates(),
      widgets: widgets.value,
    }
  }

  const canDelay = computed(() => toValue(contextKey) !== null &&
    !!useSeqUi().auth.user.value?.name && (active.value?.client ?? getClient()) === getApi().seqUiServer)

  function setQuery(value: string) {
    draft.value = value
  }

  function editQuery(change: EditToQueryOptions) {
    setQuery(withFieldCondition(draft.value, change))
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
    active.value = {
      run: snapshot, client, limitsKey: key, signal: lifetime.signal,
      pageSize: searchPageSize(client, key),
      aggregationLimit: aggregationBatchLimit(client, key),
    }
    if (selection.view.mode === 'pages') {
      const range = { from: snapshot.from, to: snapshot.to }
      setPicker(range)
      if (typeof spec.range.from === 'number') {
        preset.value = spec.range
        navigation?.replaceResults?.({ expression: spec.expression, range }, selection, preset.value)
      }
    }
    void reload(selection)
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
  ], ([key]) => {
    contextId++
    if (compareReady.value) compare.reset()
    compareReady.value = key !== null
    pending = undefined
    if (run.value && (selection.view.mode === 'pages' || preset.value)) {
      const { from, to, requestQuery } = run.value
      preset.value = undefined
      setPicker({ from, to })
      apply({ expression: requestQuery, range: { from, to } })
    } else restart(applied.value)
  })

  function setPicker(range: TimeRange) {
    picker.setInterval(toDuration(range.from), toDuration(range.to))
  }

  function commit({ spec, target, preset: saved, launch }: Intent) {
    selection = target
    preset.value = saved
    setPicker(spec.range)
    if (launch) apply(spec)
    else void show(target)
  }

  function navigate(intent: Intent, push: boolean) {
    const { spec, target, preset: saved } = intent
    const current = navigation?.current.value
    const sameLocation = current?.expression === spec.expression && isEqual(current.range, spec.range)
      && (!navigation?.replaceResults || isEqual(current.results, target))
    if (!navigation || (!push && !navigation.replaceResults) ||
      (sameLocation && (!navigation.replaceResults || isEqual(current.preset, saved)))) {
      pending = undefined
      commit(intent)
      return
    }
    // A canceled or redirected navigation must never consume the next change.
    pending = intent
    const transition: unknown = push && !sameLocation
      ? navigation.push(spec, widgets.value, target, saved)
      : navigation.replaceResults?.(spec, target, saved)
    if (transition instanceof Promise) {
      const clear = () => { if (pending === intent) pending = undefined }
      void transition.then(clear, clear)
    }
  }

  function changeResults(target: ResultLocation) {
    const current = run.value
    if (!current || disposed) return
    const fixed = selection.view.mode === 'pages' || target.view.mode === 'pages' || !!preset.value
    const range = fixed ? { from: current.from, to: current.to } : current.spec.range
    const saved = preset.value ?? (fixed && typeof current.spec.range.from === 'number' ? current.spec.range : undefined)
    navigate({ spec: { expression: current.requestQuery, range }, target, preset: saved, launch: false }, false)
  }

  function submit(spec: SearchSpec, fromEditor: boolean) {
    if (disposed) return
    setQuery(spec.expression)
    const pages = selection.view.mode === 'pages'
    const target = { view: firstView(selection.view.mode), order: selection.order }
    let saved: TimeRange | undefined
    if (pages) {
      if (fromEditor) saved = preset.value
      else if (typeof spec.range.from === 'number') {
        saved = spec.range
        spec = { ...spec, range: resolveRange(spec.range, now()) }
      }
    }
    const previous = run.value
    const sameRange = pages && previous
      ? isEqual(spec.range, { from: previous.from, to: previous.to })
      : isEqual(spec.range, preset.value ?? applied.value?.range)
    const push = spec.expression !== applied.value?.expression || !sameRange
    navigate({ spec, target, preset: saved, launch: true }, push)
  }

  function submitSpec({ expression, range }: SearchSpec) {
    submit({ expression, range: parseRange(String(range.from), String(range.to)) }, false)
  }

  function submitSearch(expression = draft.value) {
    const range = selection.view.mode === 'scroll' && preset.value
      ? preset.value : toRange(picker.from.value, picker.to.value)
    submit({ expression, range }, true)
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
      if (!next) {
        pending = undefined
        return
      }
      if (isEqual(next, previous)) return
      const { expression, range, widgets: config } = next
      const expected = pending
      pending = undefined
      const matches = expected && expected.spec.expression === expression && isEqual(expected.spec.range, range)
        && (!navigation.replaceResults || isEqual(expected.target, next.results))
      const target = next.results ?? { view: { mode: 'scroll' }, order: selection.order }
      const current = run.value
      const canonical = current && current.requestQuery === expression &&
        isEqual(range, { from: current.from, to: current.to })
      const newSearch = matches ? expected.launch : expression !== previous?.expression ||
        (!isEqual(range, previous?.range) && !canonical)
      if (!isEqual(config.aggregations, widgets.value.aggregations)) {
        void aggregations.setAggregations(config.aggregations, !newSearch)
      }
      if (newSearch) histogram.visible.value = config.histogram
      else histogram.controls.changeVisibility(config.histogram)
      if (matches) {
        commit(expected)
      } else if (newSearch) {
        selection = target
        preset.value = next.preset
        setQuery(expression ?? '')
        setPicker(range)
        apply(expression === null ? null : { expression, range })
      } else if (expression !== null && next.results && !isEqual(next.results, selection)) {
        if (target.view.mode === 'pages' && typeof range.from === 'number' && current) {
          const spec = { expression, range: { from: current.from, to: current.to } }
          commit({ spec, target, preset: range, launch: false })
          navigation.replaceResults?.(spec, target, range)
        } else {
          commit({ spec: { expression, range }, target, preset: next.preset, launch: false })
        }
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
    keywords, topValueFields, functions, pinned, columns, compare, logExport, interval, widgets, results,
    canDelay, delayedInput,
    draft: computed(() => draft.value),
    applied: computed(() => applied.value),
    hasFixedWindow: computed(() => !!preset.value && results.pagination.view.value.mode === 'scroll'),
    run, waitingForContext, setQuery, editQuery, submitSearch, submitSpec,
    histogram: histogram.controls,
    aggregations: aggregations.controls,
  }
}
