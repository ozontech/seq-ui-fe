import type { Duration } from '#seq-ui/types/duration'
import type { SeqapiV1AggregationFuncDto } from '#seq-ui/api/generated/seq-ui-server'
import type { AggregationData, AggregationTSData } from '#seq-ui/normalizers/aggregations'

export type FunctionKeys = 'count' | 'max'
export type RangeType = 'relative' | 'absolute'
export type AggregationShowType = 'table' | 'chart' | 'linear-chart'

export type AggregationMetric = {
	field: string
	fn: SeqapiV1AggregationFuncDto
	groupBy?: string
	quantiles?: number[]
	bucketRate?: string
}

export type Aggregation = AggregationMetric & {
	// Persistent layout identity is independent of the local request/revision ID.
	widgetId?: string
	widgetName?: string
	secondary?: AggregationMetric
	width?: number
	updatedAt?: Date
	height?: number
	total?: number
	data?: AggregationData | AggregationTSData | null
	query?: string
	from?: Duration
	to?: Duration
	rangeType?: RangeType
	showType?: AggregationShowType
	interval?: string
}

export type AggregationConfig = Omit<Aggregation, 'total' | 'data' | 'updatedAt' | 'interval'>

export type AggregationEntry = Readonly<{
	id: string
	config: AggregationConfig
}>

export type AggregationResult = {
	phase: 'loading' | 'ready' | 'error'
	from: string
	to: string
	data?: AggregationData | AggregationTSData
	total?: number
	updatedAt?: Date
	error?: string
	warning?: string
}

export type AggregationView = AggregationEntry & { result?: AggregationResult }

export type SaveAggregationBody = AggregationMetric & {
	index: number
	widgetName?: string
	secondary?: AggregationMetric
	shouldIgnorUpdate?: boolean
	query?: string
	from?: Duration
	to?: Duration
	rangeType?: RangeType
	showType?: AggregationShowType
	total?: number
}
