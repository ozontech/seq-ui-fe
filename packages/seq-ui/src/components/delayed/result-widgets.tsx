import { computed, defineComponent, ref } from 'vue'
import { useElementSize } from '@vueuse/core'
import { Button } from '#seq-ui-kit'
import AggregationWidget from '#seq-ui-slots/AggregationWidget'
import type { DelayedResult } from '#seq-ui/api/services/delayed'
import { Histogram } from '#seq-ui/components/histogram'
import { histogramTitle } from '#seq-ui/components/histogram-widget/title'
import { Widget } from '#seq-ui/components/widget'
import { gridColumns, GRID_GAP } from '#seq-ui/components/widget/size'
import type { SavedLayout } from '#seq-ui/composables/delayed/result-widgets'
import { partialDelayedResult } from '#seq-ui/normalizers/delayed-result'
import { prop } from '#seq-ui/lib/prop-types'

export const ResultWidgets = defineComponent({
  name: 'DelayedResultWidgets',
  props: {
    task: prop<DelayedResult>().required(),
    layout: prop<SavedLayout>().required(),
  },
  setup(props) {
    const grid = ref<HTMLElement>()
    const { width } = useElementSize(grid)
    const columns = computed(() => gridColumns(width.value))
    const saved = props.layout
    const zoom = ref<{ from: number; to: number }>()
    const points = computed(() => {
      const range = zoom.value
      const data = saved.histogram.value ?? []
      return range ? data.filter(point => point.timestamp >= range.from && point.timestamp <= range.to) : data
    })
    const total = computed(() => points.value.reduce((sum, point) => sum + point.value, 0))
    const partial = computed(() => partialDelayedResult(props.task))
    const interval = computed(() => ({
      from: { date: new Date(props.task.request.from) },
      to: { date: new Date(props.task.request.to) },
    }))

    return () => (
      <>
        {saved.histogram.value && (
          <Widget fullscreenable renderTitle={() => <div class="flex items-center gap-2">
            {histogramTitle(total.value, partial.value)}
            {zoom.value && <Button variant="outline" size="sm" whenClick={() => { zoom.value = undefined }}>Reset zoom</Button>}
          </div>}>
            <Histogram data={points.value} whenZoom={(from, to) => { zoom.value = { from: from / 1000, to: to / 1000 } }} />
          </Widget>
        )}
        {!!saved.widgets.value.length && (
          <div ref={grid} class="grid min-w-0 items-start"
            style={{ gridTemplateColumns: 'repeat(' + columns.value + ', minmax(0, 1fr))', gap: GRID_GAP + 'px' }}>
            {saved.widgets.value.map(({ id, config, data, total, error, savedIntervals }, index) => {
              return (
                <AggregationWidget fullscreenable {...config} key={id} widgetId={id}
                  index={index} data={data} total={total} error={error}
                  savedIntervals={savedIntervals}
                  warning={partial.value ? 'Partial results. Some data is missing.' : undefined}
                  gridColumns={columns.value} intervalParams={interval.value}
                  options={[]} fnOptions={[]}
                  whenMoveUp={index > 0 ? () => saved.move(id, -1) : undefined}
                  whenMoveDown={index < saved.widgets.value.length - 1 ? () => saved.move(id, 1) : undefined}
                  whenUpdate={size => saved.resize(id, size)}
                />
              )
            })}
          </div>
        )}
      </>
    )
  },
})
