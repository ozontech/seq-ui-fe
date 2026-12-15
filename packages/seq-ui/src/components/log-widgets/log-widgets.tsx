import { prop } from "#seq-ui/lib/prop-types";
import { computed, defineComponent } from "vue";

import type { AggregationsState } from "#seq-ui/composables/aggregations";
import { histogramInterval, type HistogramState } from "#seq-ui/composables/use-histogram";
import type { EditToQueryOptions } from '#seq-ui/composables/search'
import type { IntervalState } from "#seq-ui/composables/use-interval";

import HistogramWidget from "#seq-ui-slots/HistogramWidget";
import { AggregationList } from "#seq-ui/components/aggregations/list";
import { useTokensStore } from "#seq-ui/stores/tokens";
import { storeToRefs } from "pinia";

const props = {
  histogram: prop<HistogramState>().required(),
  aggregations: prop<AggregationsState>().required(),
  interval: prop<IntervalState>().required(),
  whenEditQuery: prop<(edit: EditToQueryOptions) => void>().optional(),
}

export const LogWidgets = defineComponent({
  name: 'LogWidgets',
  props,
  setup(props) {
    const tokens = useTokensStore()
    const { keywords } = storeToRefs(tokens)

    const dataset = computed(() => (
        Array.from({ length: props.histogram.state.value.x.length })
        .map((_, i) => ({
          timestamp: Number(props.histogram.state.value._x[i]) / 1000,
          value: props.histogram.state.value.y[i],
        })
      )
    ))

    const total = computed(() => props.histogram.state.value.y.reduce((acc, value) => acc + Number(value || 0), 0))

    const timeParams = computed(() => {
      const { from, to } = props.interval.toDates()

      return {
        min: new Date(from).getTime(),
        max: new Date(to).getTime(),
        step: histogramInterval({ from, to })[0]
      }
    })

    const options = computed(() => {
      return keywords.value.map(({ name = '' }) => ({
        value: name,
        label: name,
      }))
    })

    const fnOptions = computed(() => {
      return props.aggregations.aggregationFns.map((fn) => ({
        value: fn,
        label: fn,
      }))
    })

    const handleZoom = (from: number, to: number) => {
      props.interval.setInterval({ date: new Date(from) }, { date: new Date(to) })
    }

    return () => (
      <>
        {
          props.histogram.visible.value && (
            <HistogramWidget
              data={dataset.value}
              timeParams={timeParams.value}
              total={total.value}
              isLoading={props.histogram.isLoading.value}
              error={props.histogram.error.value}
              whenRefresh={props.histogram.fetchHistogram}
              whenZoom={handleZoom}
              whenClose={() => props.histogram.changeVisibility(false)}
            />
          )
        }
        <AggregationList
          state={props.aggregations}
          whenEditQuery={props.whenEditQuery}
          options={options.value}
          fnOptions={fnOptions.value}
          whenIntervalChange={({ from, to }) => props.interval.setInterval({ date: from }, { date: to })}
        />
      </>
    )
  }
})
