import { computed, watch, type Ref } from 'vue'
import type { DelayedResult } from '#seq-ui/api/services/delayed'
import { SeqapiV1AggregationFuncDto } from '#seq-ui/api/generated/seq-ui-server'
import { withFieldCondition } from '#seq-ui/helpers/log-query'
import { delayedWidgetConfigs } from '#seq-ui/normalizers/delayed-result'
import { useTokensStore } from '#seq-ui/stores/tokens'
import type { AggregationConfig } from '#seq-ui/types/aggregations'
import type { EditToQueryOptions } from '#seq-ui/types/input'
import { useFieldSearch } from '../use-field-search'
import { useDelayedDialog } from './dialog'
import type { DelayedInput } from './start'

type Refinement = EditToQueryOptions | { type: 'count'; key: string }

export function repeatInput(task: DelayedResult, widgets: AggregationConfig[], fields: string[], change?: Refinement): DelayedInput {
  const { request } = task
  const aggregations = task.status === 'done' ? [...widgets] : delayedWidgetConfigs(request, task.meta || request.meta)
  let query = request.query
  if (change?.type === 'count') {
    aggregations.push({ field: change.key, fn: SeqapiV1AggregationFuncDto.AfCount })
  } else if (change) {
    query = withFieldCondition(query, change)
  }
  return {
    query, from: request.from, to: request.to, fields,
    withDocs: request.with_docs, size: request.size, retention: request.retention,
    widgets: { histogram: !!request.histogram?.interval, aggregations },
  }
}

export function useDelayedRepeat(task: Ref<DelayedResult | undefined>, widgets: Ref<AggregationConfig[]>, fields: Ref<string[]>) {
  const { state } = useDelayedDialog()
  const tokens = useTokensStore()
  // Saved rows also carry UI metadata and unindexed fields for export.
  // Only use the search catalogue for field-based filters and counts.
  const queryFields = computed(() => new Set(Object.keys(tokens.textFieldsMap)))
  const fieldSearchHref = useFieldSearch(() => task.value?.request)
  watch(task, value => { if (!value) state.close() })

  function open(change?: Refinement) {
    if (task.value) state.open(repeatInput(task.value, widgets.value, fields.value, change))
  }

  return {
    state,
    repeat: () => open(),
    editQuery: (change: EditToQueryOptions) => open(change),
    showTopValues: (key: string) => open({ type: 'count', key }),
    queryFields, fieldSearchHref,
  }
}
