import { defineComponent } from 'vue'
import { prop } from '#seq-ui/lib/prop-types'

import AggregationWidget from '#seq-ui-slots/AggregationWidget'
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
        whenDelete: () => state.deleteAggregation(currentIndex()),
      }
    }

    function renderWidget({ id, config, result }: AggregationView, index: number) {
      return (
        <AggregationWidget
          {...config}
          key={id}
          widgetId={id}
          index={index}
          error={result?.error ?? null}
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
      return <div class={styles.container}>{state.widgets.value.map(renderWidget)}</div>
    }
  },
})
