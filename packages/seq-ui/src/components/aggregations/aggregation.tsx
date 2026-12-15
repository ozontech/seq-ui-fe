import { ref, computed, defineComponent } from 'vue'
import type { ExtractPublicPropTypes } from 'vue'
import { prop } from '#seq-ui/lib/prop-types'
import { Button, Skeleton } from '#seq-ui-kit'

import styles from './aggregation.module.css'
import { AggregationTable } from './table'

import { Widget } from '#seq-ui/components/widget'
import type { AggregationData, AggregationTSData } from '#seq-ui/normalizers/aggregations'
import type { EditToQueryOptions, Option } from '#seq-ui/types/input'
import { SeqapiV1AggregationFuncDto } from '#seq-ui/api/generated/seq-ui-server'
import type { Aggregation, SaveAggregationBody } from '#seq-ui/types/aggregations'
import { Messages } from '#seq-ui/components/shared/messages'
import { formatNumber } from '#seq-ui/helpers/format-number'
import { Loader, Info } from 'lucide-vue-next'
import { AggregationPieChart } from '#seq-ui/components/aggregations/pie-chart'
import { isTimeseriesAggregation } from '#seq-ui/helpers/aggregations'
import { AggregationLinearChart } from '#seq-ui/components/aggregations/linear-chart'
import type { LinearChartType } from '#seq-ui/constants/aggregation'
import type { Duration } from '#seq-ui/types/duration'

const DATA_LIMIT = 1000

export const aggregationItemProps = {
  widgetId: prop<string>().optional(),
  data: prop<AggregationData | AggregationTSData | null>().optional(),
  intervalParams: prop<{ from: Duration; to: Duration }>().optional(),
  total: prop<number>().optional(),
  firstSearch: prop<boolean>().optional(),
  error: prop<string | null>().optional(),
  field: prop<string>().optional(''),
  fn: prop<SeqapiV1AggregationFuncDto>().optional(SeqapiV1AggregationFuncDto.AfCount),
  groupBy: prop<string>().optional(''),
  quantiles: prop<number[]>().optional([]),
  index: prop<number>().required(),
  options: prop<Option[]>().required(),
  fnOptions: prop<Option[]>().required(),
  query: prop<Aggregation['query']>().optional(''),
  from: prop<Aggregation['from']>().optional({}),
  to: prop<Aggregation['to']>().optional({}),
  updatedAt: prop<Date>().optional(),
  showType: prop<Aggregation['showType']>().optional('table'),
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

		const isLimited = ref(true)

    const name = computed(() => {
      return `${props.fn} (${props.field || props.groupBy})`
    })

    const isLoading = computed(() => {
      return !props.firstSearch && props.data === undefined && !props.error
    })

		const limitedData = computed(() => {
			if (isLimited.value && props.showType === 'linear-chart') {
				return props.data?.slice(0, DATA_LIMIT)
			}

			return props.data
		})

    const renderCount = () => (
      <span class={styles.total}>
        { isLoading.value ? <Skeleton class="width-[40px]"/> : props.data && formatNumber(props.data.length) }
      </span>
    )


		const renderLimit = () => {
			const visible = isLimited.value && props.data && props.data.length > DATA_LIMIT

			if (props.showType !== 'linear-chart' || !visible) {
				return
			}

      return (
        <div class="self-center">
          <Info size={16}/>
        </div>
      )
			// return (
			// 	<Tooltip
			// 		class={styles.warningTooltip}
			// 		hasPaddingTop
			// 		options={{
			// 			placement: 'top-start',
			// 			interactive: true,
			// 		}}
			// 		size={400}
			// 		content={(
			// 			<>
			// 				<TextView variant={'paragraph-medium'}>
			// 					Выведено <strong>{ DATA_LIMIT }</strong>/{ props.data.length } серий
			// 					по соображениям производительности. Пожалуйста, сузьте запрос,
			// 					чтобы он возвращал меньше серий.
			// 				</TextView>
			// 				<Button
			// 					size={'sm'}
			// 					variant={'secondary'}
			// 					whenClick={() => isLimited.value = false}
			// 				>Показать все
			// 				</Button>
			// 			</>
			// 		)}
			// 		target={<Icon class={styles.warningIcon} source={ic_m_exclamation_filled} />}
			// 	/>
			// )
		}

    const renderTitle = () => {
      return (
        <div class={styles.flexContainer}>
          <span class={styles.name}>{name.value}</span>
          { renderCount() }
          { renderLimit() }
        </div>
      )
    }

    const renderError = () => (
      <div role="alert" class="flex items-center gap-3">
        {props.error}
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
      if (isTimeseriesAggregation(limitedData.value)) {
        return 'Invalid data'
      }

      return (
        <AggregationTable
          isLoading={isLoading.value}
          total={props.total}
          data={limitedData.value}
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
      if (!isTimeseriesAggregation(limitedData.value)) {
        return 'Invalid data'
      }

      return (
        <AggregationLinearChart
					from={props.intervalParams?.from ?? props.from}
					to={props.intervalParams?.to ?? props.to}
					type={chartType.value}
					field={props.groupBy || props.field}
					data={limitedData.value}
					whenZoom={props.whenIntervalChange}
				/>
      )
    }

    const renderChart = () => {
      if (isTimeseriesAggregation(limitedData.value)) {
        return 'Invalid data'
      }

      return (
        <AggregationPieChart
          data={limitedData.value}
          total={props.total}
        />
      )
    }

    const renderContent = () => {
      if (isLoading.value) {
        return renderLoader()
      }

      if (props.error) {
        return renderError()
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
        renderTitle={renderTitle}
        whenEdit={props.whenEdit}
        whenRefresh={props.whenRefresh}
        whenMoveUp={props.whenMoveUp}
        whenMoveDown={props.whenMoveDown}
        whenDelete={props.whenDelete}
      >
        <div class={styles[props.showType === 'chart' ? 'pie-chart' : props.showType]}>
          { renderContent() }
        </div>
      </Widget>
    ) : null
  },
})
