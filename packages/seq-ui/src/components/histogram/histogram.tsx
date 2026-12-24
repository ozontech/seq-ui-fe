import { prop } from "#seq-ui/lib/prop-types";
import { computed, defineComponent, ref } from "vue";
import { HistogramChart, type ChartRenderTooltip, type HistogramChartProps } from '#seq-ui/vendor/charts'
import { chartSelection } from '#seq-ui/helpers/chart-selection'
import { RequestError } from '#seq-ui/components/request-error'
import { Button, Skeleton } from '#seq-ui-kit'
import { useDark, useElementSize } from "@vueuse/core";
import { useTimezoneStore } from '#seq-ui/stores/timezone'
import { formatInTimeZone } from 'date-fns-tz'
import { secondsToMilliseconds } from 'date-fns'

const props = {
  data: prop<HistogramChartProps['data']['dataset']>().required(),
  timeParams: prop<HistogramChartProps['timeParams']>().optional(),
  isLoading: Boolean,
  error: prop<string>().optional(),
  whenRetry: prop<() => void>().optional(),
  whenZoom: prop<(from: number, to: number) => void>().required(),
}

// Keep the silhouette stable across renders, independent of the actual counts.
const skeletonHeights = [34, 48, 44, 60, 52, 68, 82, 66, 54, 62, 46, 40, 56, 72, 58, 44, 50]

function renderSkeleton(scale: HistogramChartProps['timeParams']) {
  // The chart includes both ends of its time axis. Some sources only send the step with the response.
  const count = scale && scale.step > 0 ? Math.floor((scale.max - scale.min) / scale.step) + 1 : 30
  return (
    <div role="status" class="box-border h-full pt-5 pr-6 pb-12 pl-12">
      <span class="sr-only">Loading histogram…</span>
      <div aria-hidden="true" class="grid h-full auto-cols-fr grid-flow-col items-end justify-items-center border-b border-border">
        {Array.from({ length: Math.min(count, 120) }, (_, index) => (
          <Skeleton key={index} class="w-4/5 rounded-t-sm rounded-b-none motion-reduce:animate-none"
            style={{ height: skeletonHeights[index % skeletonHeights.length] + '%', animationDelay: -index * 70 + 'ms' }} />
        ))}
      </div>
    </div>
  )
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

    function renderContent() {
      if (props.isLoading) return renderSkeleton(props.timeParams)
      if (props.error) return (
        <div class="flex h-full overflow-auto">
          <RequestError message={props.error}>
            {props.whenRetry && <Button variant="secondary" whenClick={props.whenRetry}>Retry</Button>}
          </RequestError>
        </div>
      )
      return props.data.length ? renderHistogram() : renderPlaceholder()
    }

    return () => (
      <div ref={container} class="min-w-0 overflow-hidden" style={{ height: 'var(--seq-widget-content-height, 300px)' }}>
        {renderContent()}
      </div>
    )
  }
})
