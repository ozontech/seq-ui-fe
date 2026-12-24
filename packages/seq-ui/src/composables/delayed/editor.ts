import { computed, reactive, ref, shallowRef, watch } from 'vue'
import { getApi } from '#seq-ui/api/client'
import { SeqapiV1AggregationFuncDto } from '#seq-ui/api/generated/seq-ui-server'
import type { AggregationConfig, SaveAggregationBody } from '#seq-ui/types/aggregations'
import { widgetMetrics } from '#seq-ui/helpers/widget-series'
import { useAggregations } from '../aggregations'
import { aggregationConfig } from '../search/widget-config'

// Reuse the editor's keyed model, but give it no search execution. Saving
// only changes the draft and can never submit an aggregation preview.
export function useDelayedEditor() {
  const { controls, setAggregations } = useAggregations(shallowRef(null))
  const selection = reactive(new Map<string, { selected: boolean; custom: boolean }>())
  const choices = computed(() => controls.widgets.value.map(({ id, config }) => ({
    id, config,
    get selected() { return selection.get(id)?.selected ?? true },
    set selected(value: boolean) {
      const current = selection.get(id)
      if (current) current.selected = value
      else selection.set(id, { selected: value, custom: false })
    },
    custom: selection.get(id)?.custom ?? false,
  })))
  const selected = computed(() => controls.aggregations.value[controls.aggregationEditIndex.value])
  const open = computed(() => controls.creating.value || !!selected.value)
  const knownFields = shallowRef<string[]>([])
  const fields = computed(() => {
    const names = new Set(knownFields.value)
    for (const { config } of choices.value) {
      for (const metric of widgetMetrics(config)) {
        if (metric.field) names.add(metric.field)
        if (metric.groupBy) names.add(metric.groupBy)
      }
    }
    return [...names].sort()
  })
  const error = ref('')
  const loading = ref(false)

  function initialize(configs: AggregationConfig[], query: string, names: string[] = []) {
    selection.clear()
    knownFields.value = names
    // A delayed job supports just one query and range for all widgets.
    const valid = configs.filter(config => aggregationConfig(config))
    setAggregations(valid.map(config => ({ ...config, query: '', from: undefined, to: undefined })), false)
    controls.widgets.value.forEach(({ id }, index) => {
      const config = valid[index]
      const custom = !!(config.query && config.query !== query || config.from || config.to)
      selection.set(id, { selected: !custom, custom })
    })
  }

  watch(open, async (show, _, cleanup) => {
    error.value = ''
    loading.value = show
    if (!show) return
    const controller = new AbortController()
    cleanup(() => controller.abort())
    try {
      const { data } = await getApi().seqUiServer.seqapiV1GetFields({ signal: controller.signal })
      if (controller.signal.aborted) return
      knownFields.value = [...new Set([...knownFields.value, ...(data.fields ?? []).flatMap(field =>
        field.name && field.type !== 'unknown' ? [field.name] : [],
      )])]
      if (!fields.value.length) error.value = 'No fields available.'
    } catch {
      if (!controller.signal.aborted) error.value = 'Could not load additional fields. Reopen this editor to retry.'
    } finally {
      if (!controller.signal.aborted) loading.value = false
    }
  })

  function save(value: SaveAggregationBody) {
    if (!open.value) return
    const index = controls.aggregationEditIndex.value
    const count = value.fn === SeqapiV1AggregationFuncDto.AfCount
    controls.saveAggregation({
      ...value, index, groupBy: count ? undefined : value.groupBy,
      field: count ? value.field || value.groupBy || '' : value.field,
      quantiles: value.fn === SeqapiV1AggregationFuncDto.AfQuantile ? value.quantiles : undefined,
    })
    const saved = choices.value.at(index)
    if (saved) selection.set(saved.id, { selected: true, custom: false })
    close()
  }
  function close() {
    controls.setAggregationEditIndex(-1)
  }

  return {
    choices, selected, open, fields, loading, error, initialize, save, close,
    edit: controls.setAggregationEditIndex, add: controls.createAggregation,
    index: controls.aggregationEditIndex, functions: controls.aggregationFns,
  }
}
