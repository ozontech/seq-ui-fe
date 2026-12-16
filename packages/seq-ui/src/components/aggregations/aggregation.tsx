import { RequestError } from '#seq-ui/components/request-error'
import { ref, computed, defineComponent, watch } from 'vue'
import type { ExtractPublicPropTypes } from 'vue'
import { prop } from '#seq-ui/lib/prop-types'
import { Button, Select, SelectContent, SelectItem, SelectTrigger, SelectValue, Skeleton } from '#seq-ui-kit'

import styles from './aggregation.module.css'
import { AggregationTable } from './table'
import { aggregationDownload, SERIES_LIMIT } from './data'
import { widgetLabel } from '#seq-ui/helpers/widget-series'

import { Widget } from '#seq-ui/components/widget'
import { widgetSize } from '#seq-ui/components/widget/size'
import type { AggregationData, AggregationTSData } from '#seq-ui/normalizers/aggregations'
import type { EditToQueryOptions, Option } from '#seq-ui/types/input'
import { SeqapiV1AggregationFuncDto } from '#seq-ui/api/generated/seq-ui-server'
import type { Aggregation, AggregationMetric, SaveAggregationBody } from '#seq-ui/types/aggregations'
import { Messages } from '#seq-ui/components/shared/messages'
import { formatNumber } from '#seq-ui/helpers/format-number'
import { Loader, Info } from 'lucide-vue-next'
import { AggregationPieChart } from '#seq-ui/components/aggregations/pie-chart'
import { isTimeseriesAggregation } from '#seq-ui/helpers/aggregations'
import { AggregationLinearChart } from '#seq-ui/components/aggregations/linear-chart'
import { LINEAR_CHART_TYPE_OPTIONS, type LinearChartType } from '#seq-ui/constants/aggregation'
import type { Duration } from '#seq-ui/types/duration'

export const aggregationItemProps = {
  widgetId: prop<string>().optional(),
  widgetName: prop<string>().optional(),
  secondary: prop<AggregationMetric>().optional(),
  width: prop<number>().optional(),
  height: prop<number>().optional(),
  gridColumns: prop<number>().optional(12),
  data: prop<AggregationData | AggregationTSData | null>().optional(),
  intervalParams: prop<{ from: Duration; to: Duration }>().optional(),
  savedIntervals: prop<readonly string[]>().optional(),
  total: prop<number>().optional(),
  firstSearch: prop<boolean>().optional(),
  error: prop<string | null>().optional(),
  warning: prop<string>().optional(),
  field: prop<string>().optional(''),
  fn: prop<SeqapiV1AggregationFuncDto>().optional(SeqapiV1AggregationFuncDto.AfCount),
  groupBy: prop<string>().optional(''),
  bucketRate: prop<string>().optional(),
  quantiles: prop<number[]>().optional([]),
  index: prop<number>().required(),
  options: prop<Option[]>().required(),
  fnOptions: prop<Option[]>().required(),
  query: prop<Aggregation['query']>().optional(''),
  from: prop<Aggregation['from']>().optional({}),
  to: prop<Aggregation['to']>().optional({}),
  updatedAt: prop<Date>().optional(),
  showType: prop<Aggregation['showType']>().optional('table'),
  fullscreenable: prop<boolean>().optional(false),
  whenRefresh: prop<() => void>().optional(),
  whenMoveUp: prop<() => void>().optional(),
  whenMoveDown: prop<() => void>().optional(),
  whenEdit: prop<() => void>().optional(),
  whenEditQuery: prop<(arg: EditToQueryOptions) => void>().optional(),
  whenUpdate: prop<(args: Aggregation & { index: number }) => void>().optional(),
  whenSave: prop<(args: SaveAggregationBody) => void>().optional(),
  whenDelete: prop<() => void>().optional(),
  whenIntervalChange: prop<(params: { from: Date; to: Date }) => void>().optional(),
}

export type AggregationItemProps = ExtractPublicPropTypes<typeof aggregationItemProps>

export const AggregationItem = defineComponent({
  name: 'AggregationItem',
  props: aggregationItemProps,
  setup(props) {
    const chartType = ref<LinearChartType>('default')

    const showAll = ref(false)
    watch(() => props.data, () => { showAll.value = false })
    const name = computed(() => props.widgetName || widgetLabel(props))
    const download = computed(() => !props.error && props.data?.length
      ? aggregationDownload(name.value, props.data, props)
      : undefined)
    const isLoading = computed(() => !props.firstSearch && props.data === undefined && !props.error)
    const series = computed(() => {
      if (!isTimeseriesAggregation(props.data)) return
      return showAll.value ? props.data : props.data.slice(0, SERIES_LIMIT)
    })

    const renderCount = () => (
      <span class={styles.total}>
        { isLoading.value ? <Skeleton class="width-[40px]"/> : props.data && formatNumber(props.data.length) }
      </span>
    )


    const renderTitle = () => {
      return (
        <div class={styles.flexContainer}>
          <span class={styles.name}>{name.value}</span>
          { renderCount() }
        </div>
      )
    }

    const renderWarning = (message: string) => (
      <div role="status" class="flex shrink-0 items-center gap-3 py-1 text-sm">
        <Info size={16} class="shrink-0" aria-hidden="true"/>
        <span class="min-w-0 break-words">{message}</span>
        {props.whenRefresh && <Button variant="secondary" whenClick={props.whenRefresh}>Retry</Button>}
      </div>
    )

    const renderLoader = () => {
      return (
        <div class={styles.loader}>
          <Loader class={styles.spinner}/> Loading...
        </div>
      )
    }

    const renderEmpty = () => {
      return (
        <Messages.Empty
          firstSearch={props.firstSearch}
        />
      )
    }

    const renderTable = () => {
      if (isTimeseriesAggregation(props.data)) {
        return 'Invalid data'
      }

      return (
        <AggregationTable
          isLoading={isLoading.value}
          total={props.total}
          data={props.data}
          fn={props.fn}
          field={props.field}
          groupBy={props.groupBy}
          quantiles={props.quantiles.map((quantile) => String(quantile))}
          from={props.from}
          to={props.to}
          updatedAt={props.updatedAt}
          whenEditQuery={props.whenEditQuery}
        />
      )
    }

    const renderLinearChart = () => {
      if (!series.value) return 'Invalid data'
      const count = props.data?.length ?? 0
      return (
        <>
          <div class="flex shrink-0 flex-wrap items-center gap-2 pb-2 text-sm">
            <Select value={chartType.value} whenValueChange={value => {
              const option = LINEAR_CHART_TYPE_OPTIONS.find(item => item.id === value)
              if (option) chartType.value = option.id
            }}>
              <SelectTrigger aria-label="Chart mode"><SelectValue /></SelectTrigger>
              <SelectContent>
                {LINEAR_CHART_TYPE_OPTIONS.map(({ id, label }) => <SelectItem key={id} value={id}>{label}</SelectItem>)}
              </SelectContent>
            </Select>
            {count > SERIES_LIMIT && (
              <>
                <span role="status">Showing {series.value.length} of {count} series</span>
                <Button size="sm" variant="outline" whenClick={() => { showAll.value = !showAll.value }}>
                  {showAll.value ? 'Show first ' + SERIES_LIMIT : 'Show all series'}
                </Button>
              </>
            )}
          </div>
          <AggregationLinearChart
            from={props.intervalParams?.from ?? props.from}
            to={props.intervalParams?.to ?? props.to}
            type={chartType.value}
            field={props.groupBy || props.field}
            primary={props}
            secondary={props.secondary}
            savedIntervals={props.savedIntervals}
            data={series.value}
            whenZoom={props.whenIntervalChange}
          />
        </>
      )
    }

    const renderChart = () => {
      if (isTimeseriesAggregation(props.data)) {
        return 'Invalid data'
      }

      return (
        <AggregationPieChart
          data={props.data}
          total={props.total}
        />
      )
    }

    const renderContent = () => {
      if (isLoading.value) {
        return renderLoader()
      }

      if (props.error) {
        return (
          <RequestError message={props.error}>
            {props.whenRefresh && <Button variant="secondary" whenClick={props.whenRefresh}>Retry</Button>}
          </RequestError>
        )
      }

      if (props.data?.length === 0) {
        return renderEmpty()
      }

      if (props.showType === 'table') {
        return renderTable()
      }

      if (props.showType === 'linear-chart') {
        return renderLinearChart()
      }

      return renderChart()
    }

    return () => props.field || props.groupBy ? (
      <Widget
        data-widget-id={props.widgetId}
        fullscreenable={props.fullscreenable || !!props.whenRefresh}
        resize={props.whenUpdate && {
          size: widgetSize(props, props.showType === 'linear-chart'),
          columns: props.gridColumns,
          save: size => props.whenUpdate?.({ index: props.index, field: props.field, fn: props.fn, ...size }),
        }}
        renderTitle={renderTitle}
        download={download.value}
        whenEdit={props.whenEdit}
        whenRefresh={props.whenRefresh}
        whenMoveUp={props.whenMoveUp}
        whenMoveDown={props.whenMoveDown}
        whenDelete={props.whenDelete}
      >
        <div class={styles[props.showType === 'chart' ? 'pie-chart' : props.showType]}>
          {props.warning && !props.error && renderWarning(props.warning)}
          { renderContent() }
        </div>
      </Widget>
    ) : null
  },
})
