import { prop } from '#seq-ui/lib/prop-types'
import { computed, defineComponent, ref } from 'vue'
import { useDark, useElementSize } from '@vueuse/core'
import { chartSelection } from '#seq-ui/helpers/chart-selection'
import { LinearChart } from '#seq-ui/vendor/charts'
import type { ChartRenderLegend, ChartRenderTooltip, LinearChartData } from '#seq-ui/vendor/charts'
import { useTimezoneStore } from '#seq-ui/stores/timezone'
import { formatInTimeZone } from 'date-fns-tz'
import { secondsToMilliseconds } from 'date-fns'

import styles from './chart.module.css'
import { countUnit, savedChartData } from './data'
import { AggregationLinearChartLegend } from './linear-chart-legend'

import type { AggregationTSData } from '#seq-ui/normalizers/aggregations'
import type { AggregationMetric } from '#seq-ui/types/aggregations'
import { linearStep } from '#seq-ui/helpers/linear-series'
import type { LinearChartType } from '#seq-ui/constants/aggregation'
import type { Duration } from '#seq-ui/types/duration'
import { durationToISOString } from '#seq-ui/helpers/duration'
import { Minus } from 'lucide-vue-next'

const props = {
  field: prop<string>().required(),
  primary: prop<AggregationMetric>().required(),
  secondary: prop<AggregationMetric>().optional(),
  savedIntervals: prop<readonly string[]>().optional(),
  data: prop<AggregationTSData>().required(),
  type: prop<LinearChartType>().optional('default'),
  from: prop<Duration>().optional(),
  to: prop<Duration>().optional(),
  fullHeight: prop<boolean>().optional(),
  whenZoom: prop<(params: { from: Date; to: Date }) => void>().optional(),
}

export const AggregationLinearChart = defineComponent({
  name: 'AggregationLinearChart',
  props,
  setup(props) {
    const zone = useTimezoneStore()
    const container = ref<HTMLDivElement>()
    const { width, height } = useElementSize(container)
    const dark = useDark()
    const colors = computed(() => ({
      tick: 'transparent',
      gridLine: dark.value ? '#FFFFFF26' : '#1E37691A',
      scaleLabel: dark.value ? 'white' : '#001122A8',
      averageLine: '#F88F14',
    }))
    const averageParams = computed(() => ({ enabled: props.type === 'average', label: 'Average' }))

    const interval = computed(() => {
      return {
        from: props.from ? durationToISOString(props.from) : null,
        to: props.to ? durationToISOString(props.to) : null,
      }
    })

    const chartData = computed((): LinearChartData[] => {
      if (props.savedIntervals) return savedChartData(props.data, interval.value.from, interval.value.to)
      return props.data.map((item, index) => ({
        id: String(index),
        label: item.name,
        dataset: item.result,
      }))
    })

    const timeParams = computed(() => {
      const { from, to } = interval.value

      if (props.savedIntervals || !from || !to) {
        return
      }

      const step = linearStep(from, to)

      return {
        min: new Date(from).setMilliseconds(0),
        max: new Date(to).setMilliseconds(0),
        step,
      }
    })

    const renderTooltip: ChartRenderTooltip = (timestamp, points) => {
      const active = points.find((point) => point.hovered)
      const formattedDate = formatInTimeZone(secondsToMilliseconds(timestamp), zone.timezone.name, 'dd MMMM yyyy, HH:mm:ss')

      if (!active) {
        return null
      }
      const row = props.data[Number(active.seriesId)]
      const metric = row?.metricIndex === 1 ? props.secondary : props.primary
      const step = props.savedIntervals?.[row?.metricIndex ?? 0] ?? timeParams.value?.step
      const unit = metric && (row || !props.secondary) ? countUnit(metric, step) : ''

      return (
        <div class='font-normal text-[13px] leading-4 tracking-[0] flex flex-col gap-1 bg-popover text-popover-foreground elevation p-2 rounded-lg'>
          <div class={styles.tooltipLabel}>
            <Minus style={{ color: active.color }}/>
            <span>{active.label}</span>
          </div>
          <span class='font-semibold text-[13px] leading-4 tracking-[0]'>value: {active.value}{unit}</span>
          <span class='font-normal text-[11px] leading-3 tracking-[0] mt-1;'>{formattedDate}</span>
        </div>
      )
    }

    const renderLegend: ChartRenderLegend = (chartApi) => (
      <AggregationLinearChartLegend
        field={props.field}
        data={props.data}
        chartApi={chartApi}
        type={props.type}
      />
    )

    const hooks = chartSelection((from, to) => {
      props.whenZoom?.({ from: new Date(from), to: new Date(to) })
    })
    // The bundled chart hides markers based on the size of the whole matrix.
    // A single sample still needs a marker, even next to a much denser metric.
    hooks.init = [chart => {
      if (!props.savedIntervals) return
      props.data.forEach((row, index) => {
        const points = chart.series[index + 1]?.points
        if (points && row.result.length === 1) points.show = () => true
      })
    }]
    // The bundled hover-point plugin sets its overlay dimensions only in ready().
    hooks.setSize = [chart => {
      const [plot, overlay] = chart.root.getElementsByTagName('canvas')
      if (!plot || !overlay) return
      overlay.width = plot.width
      overlay.height = plot.height
    }]

    return () => (
      <div ref={container} class={styles.linearChartWrap}>
          <LinearChart
            key={props.type}
            timezone={zone.timezone.name}
            timeParams={timeParams.value}
            connectNulls={!!props.savedIntervals}
            stacked={props.type === 'stacked'}
            averageParams={averageParams.value}
            data={chartData.value}
            width={Math.floor(width.value) || undefined}
            height={Math.floor(height.value * 0.6) || 270}
            colors={colors.value}
            renderTooltip={renderTooltip}
            renderLegend={renderLegend}
            hooks={hooks}
          />
      </div>
    )
  },
})
