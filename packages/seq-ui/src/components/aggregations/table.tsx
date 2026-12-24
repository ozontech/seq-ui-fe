import { computed, defineComponent, onScopeDispose, ref, watch } from 'vue'
import type { ComponentPublicInstance } from 'vue'
import { prop } from '#seq-ui/lib/prop-types'
import { useVirtualizer } from '@tanstack/vue-virtual'
import type { VirtualItem } from '@tanstack/vue-virtual'

import { Skeleton } from '#seq-ui-kit'
import { Messages } from '../shared/messages'
import { QueryValueActions } from '../log-field/query-value-actions'

import styles from './aggregation.module.css'
import tableStyles from './table.module.css'
import rowStyles from './table-row.module.css'

import type { AggregationData } from '#seq-ui/normalizers/aggregations'
import { dateToLocaleString, formatDuration, isEmptyDuration } from '#seq-ui/helpers/duration'
import { SeqapiV1AggregationFuncDto } from '#seq-ui/api/generated/seq-ui-server'
import { useTimezoneStore } from '#seq-ui/stores/timezone'
import type { EditToQueryOptions } from '#seq-ui/types/input'
import type { Duration } from '#seq-ui/types/duration'
import { setAnimationInterval } from '#seq-ui/helpers/timer'
import { durationToMessage } from '#seq-ui/helpers/duration-locale'
import { formatNumber } from '#seq-ui/helpers/format-number'
import { getDecimalPercent } from '#seq-ui/helpers/percents'

export const AggregationTable = defineComponent({
	name: 'AggregationTable',
	props: {
		total: prop<number>().optional(),
		isLoading: prop<boolean>().optional(false),
		skeletonRows: prop<number>().optional(6),
		quantiles: prop<string[]>().optional([]),
		field: prop<string>().required(),
		groupBy: prop<string>().required(),
		fn: prop<string>().required(),
		data: prop<AggregationData | null>().optional(),
		error: prop<string>().optional(),
		from: prop<Duration>().optional(),
		to: prop<Duration>().optional(),
		updatedAt: prop<Date>().optional(),
		whenEditQuery: prop<(arg: EditToQueryOptions) => void>().optional(),
	},
	setup(props) {
		const updateTime = ref(props.updatedAt ?? new Date())
		const tzStore = useTimezoneStore()

		watch(() => props.data, () => {
			updateTime.value = new Date()
		})

		const timezone = computed(() => {
			return tzStore.timezone.name
		})

		const updatedAtText = ref(formatDuration(updateTime.value, timezone.value))

		const timer = new AbortController()
		onScopeDispose(() => timer.abort())
		setAnimationInterval(30_001, timer.signal, () => {
			updatedAtText.value = formatDuration(updateTime.value, timezone.value)
		})

		const parentRef = ref<HTMLDivElement | null>(null)

		const rowVirtualizer = useVirtualizer(computed(() => ({
			count: props.data?.length || 0,
			getScrollElement: () => parentRef.value,
			estimateSize: () => 36,
			overscan: 3,
		})))

		const validQuantiles = computed(() => props.quantiles.filter(Boolean))
		const hasValidQuantiles = computed(() => validQuantiles.value.length > 0)
		const renderFnColumTitle = computed(() => `${props.fn}(${props.field})`)
		// In grouped metrics the bucket key is the group, not the measured field.
		const bucketField = computed(() => props.groupBy ||
			(props.fn === SeqapiV1AggregationFuncDto.AfCount ? props.field : ''))

		const virtualRows = computed(() => rowVirtualizer.value.getVirtualItems())
		const totalSize = computed(() => rowVirtualizer.value.getTotalSize())

		const renderSkeletons = () => (
			<div aria-hidden="true" class="flex min-h-0 flex-1 flex-col overflow-hidden">
				{Array.from({ length: props.skeletonRows }, (_, index) => (
					<div key={index} class={[rowStyles.tableRow, 'shrink-0', hasValidQuantiles.value
						? rowStyles.validQuantiles : rowStyles.noValidQuantiles]}
						style={{ '--quantiles': props.quantiles.length }}>
						<Skeleton class="my-1 h-3 w-2/3" />
						{validQuantiles.value.map((_, i) => <Skeleton key={i} class="my-1 h-3" />)}
						<Skeleton class="my-1 h-3 w-8 justify-self-end" />
						<Skeleton class="my-1 h-3 w-1/2 justify-self-end" />
					</div>
				))}
			</div>
		)

		const renderHeader = () => (
			<div
				class={[
					rowStyles.tableRow,
					rowStyles.tableHead,
					{
						[rowStyles.validQuantiles]: hasValidQuantiles.value,
						[rowStyles.noValidQuantiles]: !hasValidQuantiles.value,
					},
				]}
				style={{
					'--quantiles': props.quantiles.length,
				}}
			>
				<span class={rowStyles.textCell}>{bucketField.value || 'Group by'}</span>

				{hasValidQuantiles.value && (
					<>
						{
							props.quantiles.map((value, i) => (
								<span key={i} class={styles.alignRight}>
									{`p${Math.floor(Number(value) * 100)}`}
								</span>
							))
						}
					</>
				)}
				<span
					class={styles.alignRight}
				>
					%
				</span>
				<span class={[styles.alignRight, styles.fnColumn]}>
					{renderFnColumTitle.value}
				</span>
			</div>
		)

		const widgetFooter = computed(() => {
			if (!updateTime.value) {
				return null
			}

			return `updated ${updatedAtText.value}`
    })

		const renderInterval = () => {
			const { from, to } = props

			let fromToText = from?.date
        ? `${dateToLocaleString(from.date, timezone.value)} - ${dateToLocaleString(new Date(to?.date || Date.now()), timezone.value)}`
        : durationToMessage(from || {})?.join(' ')

      if (isEmptyDuration(from)) {
				fromToText = ''
			}

			return (
				<div class={styles.interval}>
					<div>{fromToText}</div>
					<div>{widgetFooter.value}</div>
				</div>
			)
		}

		const measureElement = (el: Element | ComponentPublicInstance | null) => {
			if (!el) {
				return
			}

			rowVirtualizer.value.measureElement(el as Element)

			return
		}

		const renderTableBody = () => (
			<div
				ref={parentRef}
				class={tableStyles.table}
			>
				<ol style={`height: ${totalSize.value}px`} class={tableStyles.tableBody}>
					{virtualRows.value.map(renderRow)}
				</ol>
			</div>
		)

		const renderTable = () => {
			if (props.error) {
				return (
					<div class={styles.errorMessageContainer}>
						<p class={styles.error}>Во время получения данных произошла ошибка</p>
						<p class={styles.error}>Удалите или отредактируйте агрегацию если проблема в ней</p>
						<p class={styles.error}>{props.error}</p>
					</div>
				)
			}

			if (props.data?.length === 0) {
				return (
					<Messages.Empty
						firstSearch={false}
					/>
				)
			}

			return (
				<>
					{renderHeader()}
					{props.isLoading ? renderSkeletons() : renderTableBody()}
					{props.isLoading
						? <div class={styles.interval}><Skeleton class="mb-1 h-3 w-28" /></div>
						: renderInterval()}
				</>
			)
		}

		const renderRow = (virtual: VirtualItem) => {
			if (!props.data || !props.data[virtual.index]) {
				return <div/>
			}

			const { result, name, quantiles } = props.data[virtual.index]

			const percentage = getDecimalPercent(result, props.total)
			const backgroundPercentage = getDecimalPercent(result, props.data[0].result) || 0
			const background = `${backgroundPercentage}%`

			return (
				<li
					ref={measureElement}
					class={[rowStyles.tableRow, tableStyles.percentage]}
					key={`${virtual.index}`}
					data-index={virtual.index}
					style={{
						'grid-template-columns': `minmax(50px, 1fr) ${quantiles ? `repeat(${quantiles.length}, 40px)` : ''} 48px minmax(auto, 120px)`,
						transform: `translateY(${virtual.start}px)`,
						backgroundSize: background,
					}}
				>
					<div class={rowStyles.bucket}>
						<span class={tableStyles.textCell}>{name}</span>
						{bucketField.value && props.whenEditQuery && (
							<QueryValueActions field={bucketField.value} value={name} whenEditQuery={props.whenEditQuery} />
						)}
					</div>
					{quantiles?.map((value, idx) => (
						<span class={[tableStyles.quantile, tableStyles.alignRight]} key={idx}>
							{value}
						</span>
					))}

					{ props.fn === SeqapiV1AggregationFuncDto.AfUnique ? null : (
						<>
							<span
								class={[tableStyles.numberCell, tableStyles.percentCell, tableStyles.alignRight]}
							>
								{percentage}%
							</span>
							<div
								class={[tableStyles.numberCell, tableStyles.alignRight]}
							>
								{formatNumber(result)}
							</div>
						</>
					)}
				</li>
			)
		}

		return () => renderTable()
	},
})
