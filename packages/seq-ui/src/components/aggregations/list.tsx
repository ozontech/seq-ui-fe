import { defineComponent, computed, ref } from 'vue'
import { useElementSize } from '@vueuse/core'
import { prop } from '#seq-ui/lib/prop-types'
import { ConfirmDialog } from '#seq-ui-kit'
import { widgetLabel } from '#seq-ui/helpers/widget-series'

import AggregationWidget from '#seq-ui-slots/AggregationWidget'
import { gridColumns, GRID_GAP } from '#seq-ui/components/widget/size'
import styles from './list.module.css'

import type { AggregationsState } from '#seq-ui/composables/aggregations'
import type { Aggregation, AggregationView, SaveAggregationBody } from '#seq-ui/types/aggregations'
import type { EditToQueryOptions, Option } from '#seq-ui/types/input'

export const AggregationList = defineComponent({
  name: 'AggregationList',
  props: {
    state: prop<AggregationsState>().required(),
    preview: prop<boolean>().optional(false),
    whenEditQuery: prop<(edit: EditToQueryOptions) => void>().optional(),
    whenIntervalChange: prop<(range: { from: Date; to: Date }) => void>().optional(),
    options: prop<Option[]>().required(),
    fnOptions: prop<Option[]>().required(),
  },
  setup(props) {
    const state = props.state
    const container = ref<HTMLDivElement>()
    const { width } = useElementSize(container)
    const columns = computed(() => gridColumns(width.value))
    const deleteId = ref<string>()
    const target = computed(() => state.widgets.value.find(widget => widget.id === deleteId.value))

    function confirmDeletion() {
      const id = deleteId.value
      deleteId.value = undefined
      if (id) state.deleteAggregation(id)
    }

    function actions(id: string, index: number) {
      // A host slot may keep a callback while the list changes.
      const currentIndex = () => state.widgets.value.findIndex(widget => widget.id === id)
      return {
        whenEdit: () => {
          const target = currentIndex()
          if (target >= 0) state.setAggregationEditIndex(target)
        },
        whenUpdate: (patch: Aggregation) => state.updateAggregation({ ...patch, index: currentIndex() }),
        whenSave: (value: SaveAggregationBody) => {
          const target = currentIndex()
          if (target >= 0) state.saveAggregation({ ...value, index: target })
        },
        whenRefresh: () => state.refresh(id),
        whenMoveUp: index > 0 ? () => state.move(id, -1) : undefined,
        whenMoveDown: index < state.widgets.value.length - 1 ? () => state.move(id, 1) : undefined,
        whenDelete: () => { deleteId.value = id },
      }
    }

    function renderWidget({ id, config, result }: AggregationView, index: number) {
      return (
        <AggregationWidget
          {...config}
          key={props.preview ? config.showType : id}
          widgetId={id}
          preview={props.preview}
          previewRows={props.preview ? state.aggregationsData.value[state.aggregationEditIndex.value]?.length : undefined}
          index={index}
          gridColumns={columns.value}
          error={result?.error ?? null}
          warning={result?.warning}
          total={result?.total}
          data={result?.data}
          updatedAt={result?.updatedAt}
          intervalParams={result && {
            from: { date: new Date(result.from) },
            to: { date: new Date(result.to) },
          }}
          whenEditQuery={props.whenEditQuery}
          whenIntervalChange={props.whenIntervalChange}
          options={props.options}
          fnOptions={props.fnOptions}
          {...(props.preview ? {} : actions(id, index))}
        />
      )
    }

    return () => {
      if (props.preview) return state.preview.value && renderWidget(state.preview.value, -1)
      if (!state.widgets.value.length) return null
      const config = target.value?.config
      return (
        <>
          <div ref={container} class={styles.container} style={{ '--columns': columns.value, gap: GRID_GAP + 'px' }}>
            {state.widgets.value.map(renderWidget)}
          </div>
          <ConfirmDialog
            open={!!config}
            title="Delete aggregation?"
            description={config ? 'Remove “' + (config.widgetName || widgetLabel(config)) + '” from this search?' : ''}
            confirmLabel="Delete aggregation"
            destructive
            whenCancel={() => { deleteId.value = undefined }}
            whenConfirm={confirmDeletion}
          />
        </>
      )
    }
  },
})
