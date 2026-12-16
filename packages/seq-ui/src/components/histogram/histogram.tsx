import { prop } from "#seq-ui/lib/prop-types";
import { computed, defineComponent, ref } from "vue";
import { HistogramChart, type ChartRenderTooltip, type HistogramChartProps } from '#seq-ui/vendor/charts'
import { chartSelection } from '#seq-ui/helpers/chart-selection'
import { useDark, useElementSize } from "@vueuse/core";
import { useTimezoneStore } from '#seq-ui/stores/timezone'
import { formatInTimeZone } from 'date-fns-tz'
import { secondsToMilliseconds } from 'date-fns'

const props = {
  data: prop<HistogramChartProps['data']['dataset']>().required(),
  timeParams: prop<HistogramChartProps['timeParams']>().optional(),
  whenZoom: prop<(from: number, to: number) => void>().required(),
}

export const Histogram = defineComponent({
  name: 'HistogramChart',
  props,
  setup(props) {
    const zone = useTimezoneStore()
    const renderPlaceholder = () => (
      <div class="w-full h-full flex justify-center items-center text-sm text-muted-foreground">
        No histogram data.
      </div>
    )

    const isDark = useDark()
    const container = ref<HTMLDivElement>()
    const { width, height } = useElementSize(container)
    const colors = computed(() => ({ scaleLabel: isDark.value ? 'white' : 'black' }))
    const data = computed(() => ({ dataset: props.data }))

    const renderTooltip: ChartRenderTooltip = (timestamp, points) => {
      const active = points[0]
      const formattedDate = formatInTimeZone(secondsToMilliseconds(timestamp), zone.timezone.name, 'dd MMMM yyyy, HH:mm:ss')

      if (!active) {
        return null
      }

      return (
        <div class='font-normal text-[13px] leading-4 tracking-[0] flex flex-col gap-1 bg-popover text-popover-foreground elevation p-2 rounded-lg'>
          <span class='font-semibold text-[13px] leading-4 tracking-[0]'>value: {active.value}</span>
          <span class='font-normal text-[11px] leading-3 tracking-[0] mt-1;'>{formattedDate}</span>
        </div>
      )
    }

    const hooks = chartSelection((from, to) => props.whenZoom(from, to))
    const renderHistogram = () => (
      <HistogramChart
        timezone={zone.timezone.name}
        data={data.value}
        timeParams={props.timeParams}
        hooks={hooks}
        width={Math.floor(width.value) || undefined}
        height={Math.floor(height.value) || 300}
        colors={colors.value}
        renderTooltip={renderTooltip}
      />
    )

    return () => props.data.length ? (
      <div ref={container} class="min-w-0 overflow-hidden" style={{ height: 'var(--seq-widget-content-height, 300px)' }}>
        {renderHistogram()}
      </div>
    ) : renderPlaceholder()
  }
})
