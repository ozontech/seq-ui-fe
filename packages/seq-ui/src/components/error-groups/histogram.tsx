import { RequestError } from '#seq-ui/components/request-error'
import { computed, defineComponent, ref, watch } from 'vue'
import { Button } from '#seq-ui-kit'
import { prop } from '#seq-ui/lib/prop-types'
import { getErrorGroupsApi } from '#seq-ui/api/services/error-groups'
import { useGroupRequest } from '#seq-ui/composables/error-groups/request'
import { histogramScale, histogramSelection, PERIOD_ERROR, type ErrorPeriodValue } from '#seq-ui/composables/error-groups/period'
import { Histogram } from '../histogram'
import { Widget } from '../widget'

type History = { buckets?: { time: string; count: number }[]; interval: number }

export const ErrorHistogram = defineComponent({
  name: 'ErrorHistogram',
  props: {
    request: prop<{ time_range?: ErrorPeriodValue }>().optional(),
    whenZoom: prop<(from: string, to: string) => void>().optional(),
  },
  setup(props) {
    const rejectedZoom = ref(0)
    const { data, error, loading, retry } = useGroupRequest(() => props.request, async (request, signal) => {
      const now = Date.now()
      const history = await getErrorGroupsApi().post<History>('hist', request, signal)
      return { ...history, now, period: request.time_range }
    })
    watch(data, () => { rejectedZoom.value = 0 })
    const points = computed(() => (data.value?.buckets ?? [])
      .map(({ time, count }) => ({ timestamp: Date.parse(time) / 1000, value: Number(count) }))
      .filter(point => Number.isFinite(point.timestamp) && Number.isFinite(point.value))
      .sort((a, b) => a.timestamp - b.timestamp))
    const timeParams = computed(() => {
      const first = points.value.at(0)
      const last = points.value.at(-1)
      if (!first || !last || !data.value) return
      const { period, now, interval } = data.value
      return histogramScale(period, now, interval, first.timestamp * 1000, last.timestamp * 1000)
    })

    function zoom(from: number, to: number) {
      if (!data.value) return
      const range = histogramSelection(data.value.period, data.value.now, from, to)
      if (!range) {
        // Reset the chart's local selection without changing the URL or reloading the report.
        rejectedZoom.value++
        return
      }
      rejectedZoom.value = 0
      props.whenZoom?.(range.from, range.to)
    }

    return () => props.request && (
      <Widget renderTitle={() => <span class="font-semibold">Error occurrences</span>} fullscreenable whenRefresh={retry}>
        {loading.value ? <div role="status">Loading histogram…</div>
          : error.value ? <RequestError message={`Could not load histogram. ${error.value}`}>
            <Button variant="secondary" whenClick={retry}>Retry</Button>
          </RequestError>
          : <>
            {!!rejectedZoom.value && <p role="alert">{PERIOD_ERROR}</p>}
            <Histogram key={rejectedZoom.value} data={points.value} timeParams={timeParams.value} whenZoom={zoom} />
          </>}
      </Widget>
    )
  },
})
