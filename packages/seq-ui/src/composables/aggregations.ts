import { computed, ref, shallowRef } from 'vue'
import { isEqual } from 'lodash'

import { SeqapiV1AggregationFuncDto } from '#seq-ui/api/generated/seq-ui-server'
import type {
  Aggregation, AggregationConfig, AggregationEntry, AggregationView, SaveAggregationBody,
} from '#seq-ui/types/aggregations'
import type { ActiveSearch } from './search/search-state'
import { aggregationConfig } from './search/widget-config'
import { useAggregationResults } from './search/use-aggregation-results'

export type AggregationsState = ReturnType<typeof useAggregations>['controls']

function sameRequest(a: AggregationConfig, b: AggregationConfig) {
  const request = (config: AggregationConfig) => ({
    secondary: config.secondary,
    field: config.field,
    fn: config.fn,
    groupBy: config.groupBy,
    bucketRate: config.bucketRate,
    quantiles: config.fn === SeqapiV1AggregationFuncDto.AfQuantile ? config.quantiles : undefined,
    query: config.query,
    from: config.from,
    to: config.to,
    timeseries: config.showType === 'linear-chart',
  })
  return isEqual(request(a), request(b))
}

export const useAggregations = (active: ActiveSearch) => {
  const entries = shallowRef<AggregationEntry[]>([])
  const { results, load, remove, clear, enabled } = useAggregationResults(active)
  const aggregationFns = Object.values(SeqapiV1AggregationFuncDto)
  const limit = ref(5)
  let nextId = 0

  const aggregations = computed(() => entries.value.map(({ config }) => config))
  const widgets = computed<AggregationView[]>(() => entries.value.map(entry => ({
    ...entry, result: results.get(entry.id),
  })))

  // Expose the original index-based slot API as projections of the keyed state.
  const aggregationsData = computed(() => widgets.value.map(widget => widget.result?.data))
  const error = computed(() => {
    const errors: Record<number, string> = {}
    widgets.value.forEach(({ result }, index) => {
      if (result?.error) errors[index] = result.error
    })
    return Object.keys(errors).length ? errors : null
  })
  const hasErrors = computed(() => !!error.value)
  const editingId = ref<string>()
  const creating = ref(false)
  const aggregationEditIndex = computed(() => entries.value.findIndex(entry => entry.id === editingId.value))
  const previewEntry = shallowRef<AggregationEntry>()
  const preview = computed(() => previewEntry.value && ({
    ...previewEntry.value, result: results.get(previewEntry.value.id),
  }))

  function clearPreview() {
    if (previewEntry.value) remove(previewEntry.value.id)
    previewEntry.value = undefined
  }

  function setAggregationEditIndex(index: number) {
    clearPreview()
    creating.value = false
    editingId.value = entries.value[index]?.id
  }

  function createAggregation() {
    setAggregationEditIndex(-1)
    creating.value = true
  }

  function setLimit(value: number) {
    if (Number.isSafeInteger(value) && value > 0) limit.value = value
  }

  function clearAggregationsData() {
    clearPreview()
    clear()
  }

  function fetchAggregations() {
    clearAggregationsData()
    return load(entries.value, limit.value)
  }

  function refresh(id: string) {
    const entry = entries.value.find(item => item.id === id)
    if (entry) return load([entry], limit.value)
  }

  function createEntry(config: AggregationConfig): AggregationEntry {
    return { id: `aggregation-${++nextId}`, config }
  }

  // URLs contain no local request IDs. Match each occurrence once, reserving exact
  // matches first so that moving or inserting an identical widget is safe.
  function setAggregations(list: AggregationConfig[], reload = true) {
    const remaining = new Set(entries.value)
    const configs = list.flatMap(value => aggregationConfig(value) ?? [])
    function take(matches: (entry: AggregationEntry) => boolean) {
      for (const entry of remaining) {
        if (!matches(entry)) continue
        remaining.delete(entry)
        return entry
      }
    }
    const matched = configs.map(config => take(entry => isEqual(entry.config, config)))
    const changed: AggregationEntry[] = []
    entries.value = configs.map((config, index) => {
      if (matched[index]) return matched[index]
      const match = take(entry => sameRequest(entry.config, config))
      if (match) return { id: match.id, config }
      const entry = createEntry(config)
      changed.push(entry)
      return entry
    })
    for (const { id } of remaining) {
      remove(id)
      if (editingId.value === id) setAggregationEditIndex(-1)
    }
    if (reload) return load(changed, limit.value)
  }

  function changeOrder(list: AggregationConfig[]) {
    const byConfig = new Map(entries.value.map(entry => [entry.config, entry]))
    const ordered = list.map(config => byConfig.get(config))
    if (ordered.length === byConfig.size && new Set(ordered).size === ordered.length &&
      ordered.every((entry): entry is AggregationEntry => !!entry)) {
      entries.value = ordered
    } else {
      return setAggregations(list)
    }
  }

  function move(id: string, delta: number) {
    const list = entries.value.slice()
    const index = list.findIndex(entry => entry.id === id)
    if (index < 0 || !list[index + delta]) return
    const [item] = list.splice(index, 1)
    list.splice(index + delta, 0, item)
    entries.value = list
  }

  // Index-based callers remain supported. A pending confirmation must use the
  // local entry ID because another widget can take the same position.
  function deleteAggregation(target: number | string) {
    const entry = typeof target === 'number' ? entries.value[target] : entries.value.find(item => item.id === target)
    if (!entry) return
    if (entry.id === editingId.value) setAggregationEditIndex(-1)
    remove(entry.id)
    entries.value = entries.value.filter(item => item.id !== entry.id)
  }

  function pushAggregation(value: AggregationConfig) {
    const config = aggregationConfig(value)
    if (!config) return
    const entry = createEntry(config)
    entries.value = [...entries.value, entry]
    return load([entry], limit.value)
  }

  function showTopValues(field: string) {
    return pushAggregation({ field, fn: SeqapiV1AggregationFuncDto.AfCount })
  }

  function updateAggregation({ index, ...patch }: Aggregation & { index: number }) {
    const previous = entries.value[index]
    if (!previous) return
    const config = aggregationConfig({ ...previous.config, ...patch })
    if (!config || isEqual(previous.config, config)) return
    const entry = { id: previous.id, config }
    entries.value = entries.value.map(item => item === previous ? entry : item)
    if (!sameRequest(previous.config, config)) return load([entry], limit.value)
  }

  function previewAggregation(value: AggregationConfig) {
    clearPreview()
    const config = aggregationConfig(value)
    if (!enabled.value || !config) return
    previewEntry.value = createEntry(config)
    return load([previewEntry.value], 1)
  }

  function saveAggregation(value: SaveAggregationBody) {
    if (value.shouldIgnorUpdate) return previewAggregation(value)
    clearPreview()
    if (value.index === -1) return pushAggregation(value)
    return updateAggregation(value)
  }

  const controls = {
    aggregations, filteredAggregations: aggregations, widgets, aggregationsData, aggregationFns,
    error, hasErrors, limit, setLimit, aggregationEditIndex, setAggregationEditIndex,
    setAggregations: (list: AggregationConfig[]) => setAggregations(list), changeOrder, move, creating, createAggregation, addAggregation: pushAggregation,
    updateAggregation, deleteAggregation, pushAggregation, showTopValues, saveAggregation,
    clearAggregations: () => setAggregations([]), fetchAggregations,
    refresh, preview, previewAggregation, clearPreview, enabled,
  }
  return { controls, clearAggregationsData, setAggregations }
}
