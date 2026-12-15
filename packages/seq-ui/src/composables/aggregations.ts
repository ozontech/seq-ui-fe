import { ref, computed, toRaw, type Ref } from 'vue'
import { chunk } from 'lodash'
import { is } from 'ramda'

import type { Aggregation, GroupedAggregations, SaveAggregationBody } from '#seq-ui/types/aggregations'
import { getApi } from '#seq-ui/api/client'
import { addRequestDelay } from '#seq-ui/helpers/add-request-delay'
import { SeqapiV1AggregationFuncDto } from '#seq-ui/api/generated/seq-ui-server'
import { durationToISOString, isEmptyDuration } from '#seq-ui/helpers/duration'
import type { SearchRun } from './search/search-state'
import { getClosestPrettyTime } from '#seq-ui/helpers/closest-pretty-time'
import { LINEAR_CHART_POINTS_LIMIT } from '#seq-ui/constants/search'

const defaultFn = () => SeqapiV1AggregationFuncDto.AfCount
export type NoDataAg = Omit<Aggregation, 'data'>
type AgData = Aggregation['data']

export type AggregationsState = ReturnType<typeof useAggregations>

export const useAggregations = (run: Ref<SearchRun | null>) => {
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

	async function fetchAggregation({
		field,
		fn,
		groupBy,
		quantiles,
		showType,
	}: Aggregation, index?: number) {
		clearErrors(false, index)

		const current = run.value
		if (!current) return
		const { from, to } = current
		const prettyTimeInterval = getClosestPrettyTime({ from, to, count: LINEAR_CHART_POINTS_LIMIT })[0]

		const result = await getApi().seqUiServer.fetchAggregation({
			query: current.spec.expression,
			from,
			to,
			aggregations: [
				{
					field,
					group_by: groupBy || undefined,
					agg_func: fn || defaultFn(),
					quantiles: fn === SeqapiV1AggregationFuncDto.AfQuantile ? quantiles : undefined,
					interval: `${prettyTimeInterval}ms`,
				},
			],
			timeseries: showType === 'linear-chart',
		})

		if (current !== run.value) return
		if (result?.error && is(String, result.error) && index !== undefined) {
			error.value = {
				...error.value,
				[index]: result.error,
			}
		}

		return result?.data
	}

	async function fetchIndependentAggregation(
		aggregation: GroupedAggregations,
		index?: number,
	) {
		clearErrors(false, index)
		const { from, to, aggregations, showType } = aggregation
		const current = run.value
		if (!current) return
		const requestFrom = isEmptyDuration(from) ? current.from : durationToISOString(from)
		const requestTo = isEmptyDuration(to) ? current.to : durationToISOString(to)

		const prettyTimeInterval = getClosestPrettyTime({
			from: requestFrom,
			to: requestTo,
			count: LINEAR_CHART_POINTS_LIMIT,
		})[0]

		const body = {
			query: aggregation.query || current.spec.expression,
			from: requestFrom,
			to: requestTo,
			index,
			aggregations: aggregations.map((agg) => ({
				field: agg.field,
				group_by: agg.groupBy || undefined,
				agg_func: agg.fn || defaultFn(),
				interval: `${prettyTimeInterval}ms`,
				quantiles: agg.fn === SeqapiV1AggregationFuncDto.AfQuantile ? agg.quantiles : undefined,
			})),
			timeseries: showType === 'linear-chart',
		}

		const result = await getApi().seqUiServer.fetchAggregation(body)

		if (current !== run.value) return
		if (result?.error && is(String, result.error) && index !== undefined) {
			error.value = {
				...error.value,
				[index]: result.error,
			}
		}

		return result?.data
	}

	async function fetchChunk(aggs: GroupedAggregations, current: SearchRun) {
		const requestFrom = isEmptyDuration(aggs.from) ? current.from : durationToISOString(aggs.from)
		const requestTo = isEmptyDuration(aggs.to) ? current.to : durationToISOString(aggs.to)
		const prettyTimeInterval = getClosestPrettyTime({
			from: requestFrom,
			to: requestTo,
			count: LINEAR_CHART_POINTS_LIMIT,
		})[0]

		const result = await getApi().seqUiServer.fetchAggregationsChunk({
			aggs: aggs.aggregations.map((agg) => ({ ...agg, interval: `${prettyTimeInterval}ms` })),
			query: aggs.query || current.spec.expression,
			from: requestFrom,
			to: requestTo,
			timeseries: aggs.showType === 'linear-chart',
		})

		if (current !== run.value) return
		aggs.aggregations.forEach((widget, position) => {
			// Network grouping must not reorder the widgets in the URL.
			const index = aggregations.value.indexOf(widget)
			if (index < 0) return
			if (typeof result?.error === 'string') {
				error.value = { ...error.value, [index]: result.error }
			}
			const item = result?.data?.[position]
			if (!item) return
			aggregationsData.value[index] = item.aggregation
			aggregations.value[index].total = item.total
		})
	}

	async function fetchAggregations() {
		clearAggregationsData()
		const current = run.value
		if (!current) return
		for (const group of groupAggregations(filteredAggregations.value)) {
			if (current !== run.value) return
			await addRequestDelay(fetchChunk(group, current), 1000)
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
		const data = await fetchIndependentAggregation({
			...aggregation,
			aggregations: [aggregation],
		}, index)
		if (!data || !widget || widget !== aggregations.value[index]) return

		aggregationsData.value[index] = data.aggregation
		aggregations.value[index].total = data.total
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
		const index = aggregations.value.push(ag) - 1
		const widget = aggregations.value[index]
		const data = await fetchAggregation(ag, index)
		if (!data || widget !== aggregations.value[index]) return

		aggregationsData.value[index] = data.aggregation
		widget.total = data.total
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
