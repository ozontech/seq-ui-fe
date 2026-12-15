import { prop } from "#seq-ui/lib/prop-types";
import { computed, defineComponent } from "vue";

import type { AggregationsState } from "#seq-ui/composables/aggregations";
import { histogramInterval, type HistogramState } from "#seq-ui/composables/use-histogram";
import type { IntervalState } from "#seq-ui/composables/use-interval";

import HistogramWidget from "#seq-ui-slots/HistogramWidget";
import { AggregationList } from "#seq-ui/components/aggregations/list";
import { useTokensStore } from "#seq-ui/stores/tokens";
import { storeToRefs } from "pinia";

const props = {
  histogram: prop<HistogramState>().required(),
  aggregations: prop<AggregationsState>().required(),
  interval: prop<IntervalState>().required(),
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

    const intervalParams = computed(() => {
      const { from, to } = props.interval.toDates()
      return { from: { date: new Date(from) }, to: { date: new Date(to) } }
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
              whenZoom={handleZoom}
              whenClose={() => props.histogram.changeVisibility(false)}
            />
          )
        }
        <AggregationList
          error={props.aggregations.error.value}
          aggregations={props.aggregations.aggregations.value}
          data={props.aggregations.aggregationsData.value}
          options={options.value}
          fnOptions={fnOptions.value}
          intervalParams={intervalParams.value}
          whenIntervalChange={({ from, to }) => props.interval.setInterval({ date: from }, { date: to })}
          whenSetAggregationEditIndex={props.aggregations.setAggregationEditIndex}
          whenChangeOrder={props.aggregations.changeOrder}
          whenUpdate={props.aggregations.updateAggregation}
          whenSave={props.aggregations.saveAggregation}
          whenDelete={props.aggregations.deleteAggregation}
        />
      </>
    )
  }
})
