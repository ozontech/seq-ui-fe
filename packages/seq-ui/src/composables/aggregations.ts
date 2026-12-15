import { ref, computed, toRaw } from 'vue'
import { sub } from 'date-fns'
import { chunk } from 'lodash'
import { is } from 'ramda'

import type { Aggregation, GroupedAggregations, SaveAggregationBody } from '#seq-ui/types/aggregations'
import { addRequestDelay } from '#seq-ui/helpers/add-request-delay'
import { SeqapiV1AggregationFuncDto } from '#seq-ui/api/generated/seq-ui-server'
import { isEmptyDuration } from '#seq-ui/helpers/duration'
import type { Duration } from '#seq-ui/types/duration'
import type { ActiveSearch, SearchExecution } from './search/search-state'
import { getClosestPrettyTime } from '#seq-ui/helpers/closest-pretty-time'
import { LINEAR_CHART_POINTS_LIMIT } from '#seq-ui/constants/search'

const defaultFn = () => SeqapiV1AggregationFuncDto.AfCount
export type NoDataAg = Omit<Aggregation, 'data'>
type AgData = Aggregation['data']

export type AggregationsState = ReturnType<typeof useAggregations>

export const useAggregations = (active: ActiveSearch) => {
	const aggregations = ref<NoDataAg[]>([])

	const filteredAggregations = computed(() => {
		return aggregations.value.filter((ag) => ag && ag.fn && (ag.field || ag.groupBy))
	})

	const error = ref<Record<number, string | undefined> | null>(null)

	const aggregationsData = ref<AgData[]>([])
	const aggregationFns = Object.values(SeqapiV1AggregationFuncDto)
	const limit = ref(5)
	const isErrorFromPreview = ref(false)
	const aggregationEditIndex = ref(-1)
	const blockIndex = ref(0)

	const hasErrors = computed(() => (
    !isErrorFromPreview.value &&
    error.value !== null &&
    Object.values(error.value).some((item) => is(String, item))
  ))

	function setAggregationEditIndex(index: number) {
		aggregationEditIndex.value = index
	}

	function setLimit(value: number) {
		limit.value = value
	}

	function setAggregationsData(value: AgData[]) {
		aggregationsData.value = value
	}

	function clearErrors(isChunk: boolean, idx?: number) {
		if (isChunk) {
			error.value = null
			return
		}

		if (idx === undefined || !error.value?.[idx]) return

		error.value[idx] = undefined
	}

	function changeOrder(aggs: Aggregation[]) {
		aggregations.value = aggs
		aggregationsData.value = aggs.map((agg) => {
			return agg?.data
		})
	}

	function addAggregation({
		field,
		fn,
		height,
		width,
		updatedAt,
		groupBy,
		data,
		quantiles,
		query,
		from,
		to,
		rangeType,
		showType,
	}: Aggregation) {
		aggregations.value.push({
			field,
			fn,
			height,
			width,
			updatedAt,
			groupBy,
			quantiles,
			query,
			from,
			to,
			rangeType,
			showType,
		})
		aggregationsData.value.push(data)
	}

	function deleteAggregation(index: number) {
		clearErrors(false, index)
		isErrorFromPreview.value = false
		aggregations.value = aggregations.value.filter((_, idx) => idx !== index)
		aggregationsData.value = aggregationsData.value.filter((_, idx) => idx !== index)
	}

	function updateAggregation({
		index,
		fn,
		height,
		width,
		field,
		groupBy,
		quantiles,
		query,
		from,
		to,
		rangeType,
		showType,
	}: Aggregation & { index: number }) {
		clearErrors(false, index)
		isErrorFromPreview.value = false
		aggregations.value = aggregations.value.map((ag, idx) => {
			return idx === index ? {
				...ag,
				fn: fn ?? ag.fn,
				field: field ?? ag.field,
				height: height ?? ag.height,
				width: width ?? ag.width,
				updatedAt: new Date(),
				groupBy: groupBy ?? ag.groupBy,
				quantiles: quantiles ?? ag.quantiles,
				query: query ?? ag.query,
				from: from ?? ag.from,
				to: to ?? ag.to,
				rangeType: rangeType ?? ag.rangeType,
				showType: showType ?? ag.showType,
			} : ag
		})
	}

	async function fetchChunk(group: GroupedAggregations, current: SearchExecution, targets = group.aggregations) {
		const { run, client, signal } = current
		const boundary = (value: Duration | undefined, fallback: string) => {
			if (!value || isEmptyDuration(value)) return fallback
			return (value.date ?? sub(run.startedAt, value)).toISOString()
		}
		const from = boundary(group.from, run.from)
		const to = boundary(group.to, run.to)
		const [step] = getClosestPrettyTime({ from, to, count: LINEAR_CHART_POINTS_LIMIT })

		const result = await client.fetchAggregationsChunk({
			aggs: group.aggregations.map(agg => ({ ...agg, interval: `${step}ms` })),
			query: group.query || run.requestQuery,
			from,
			to,
			timeseries: group.showType === 'linear-chart',
		}, signal).catch(() => null)

		if (current !== active.value || signal.aborted) return
		targets.forEach((widget, position) => {
			// Network grouping must not reorder the widgets in the URL.
			const index = aggregations.value.indexOf(widget)
			if (index < 0) return
			const item = result?.data?.[position]
			if (!item) {
				const message = typeof result?.error === 'string' ? result.error : 'Could not load aggregation.'
				error.value = { ...error.value, [index]: message }
				return
			}
			aggregationsData.value[index] = item.aggregation
			aggregations.value[index].total = item.total
		})
	}

	async function fetchAggregations() {
		clearAggregationsData()
		const current = active.value
		if (!current) return
		const groups = groupAggregations(filteredAggregations.value)
		for (const [index, group] of groups.entries()) {
			if (current !== active.value || current.signal.aborted) return
			const request = fetchChunk(group, current)
			if (index === groups.length - 1) return request
			await addRequestDelay(request, 1000, current.signal)
		}
	}

	function groupAggregations(list: Aggregation[]): GroupedAggregations[] {
		const result: Record<string, GroupedAggregations> = {}
		const finalList: GroupedAggregations[] = []

		list.forEach((item) => {
			const timeseries = item.showType === 'linear-chart'
			const key = JSON.stringify([item.query, item.from, item.to, timeseries])
			if (result[key]) {
				result[key].aggregations?.push(toRaw(item))
				return
			}
			result[key] = {
				query: item.query,
				from: toRaw(item.from),
				to: toRaw(item.to),
				field: item.field,
				fn: item.fn,
				showType: item.showType,

				aggregations: [toRaw(item)],
			}
		})

		Object.values(result).forEach((res) => {
			const chunks = chunk(res.aggregations, limit.value)
			for (const chunk of chunks) {
				finalList.push({
					...res,
					aggregations: chunk,
				})
			}
		})

		return finalList
	}

	async function saveAggregation({
		field,
		fn,
		index,
		groupBy,
		quantiles,
		query,
		from,
		to,
		rangeType,
		showType,
		shouldIgnorUpdate = false,
	}: SaveAggregationBody) {
		clearErrors(false, index)
		isErrorFromPreview.value = false
		const aggregation = {
			field,
			fn,
			groupBy,
			quantiles,
			query,
			from,
			to,
			rangeType,
			showType,
		}
		aggregationsData.value[index] = undefined

		isErrorFromPreview.value = shouldIgnorUpdate

		if (!shouldIgnorUpdate) {
			updateAggregation({
				index,
				...aggregation,
			})
		}

		const widget = aggregations.value[index]
		const current = active.value
		if (current && widget) {
			await fetchChunk({ ...aggregation, aggregations: [aggregation] }, current, [widget])
		}
	}

	async function createAggregation() {
		aggregations.value.push({
			field: '',
			fn: defaultFn(),
			showType: 'table',
		})
		aggregationsData.value.push(undefined)
		setAggregationEditIndex(aggregations.value.length - 1)
	}

	async function pushAggregation(ag: {
		field: string
		fn: SeqapiV1AggregationFuncDto
	}) {
		aggregations.value.push(ag)
		const current = active.value
		if (current) await fetchChunk({ ...ag, aggregations: [ag] }, current)
	}

	function setAggregations(list: Aggregation[]) {
		aggregations.value = list
	}

	function clearAggregations() {
		setAggregations([])
	}

	function clearAggregationsData() {
		clearErrors(true)
		isErrorFromPreview.value = false
		for (const ag of aggregations.value) delete ag.total
		setAggregationsData([])
	}

	return {
		aggregations,
		filteredAggregations,
		aggregationsData,
		aggregationFns,
		limit,
		error,
		hasErrors,
		aggregationEditIndex,
		blockIndex,

		setLimit,
		setAggregationEditIndex,
		setAggregationsData,
		setAggregations,

		changeOrder,

		createAggregation,
		addAggregation,
		updateAggregation,
		deleteAggregation,
		pushAggregation,

		clearAggregations,
		clearAggregationsData,

		saveAggregation,
		fetchAggregations,
	}
}
