import type { Duration } from '#seq-ui/types/duration'
import type { SeqapiV1AggregationFuncDto } from '#seq-ui/api/generated/seq-ui-server'
import type { AggregationData, AggregationTSData } from '#seq-ui/normalizers/aggregations'

export type FunctionKeys = 'count' | 'max'
export type RangeType = 'relative' | 'absolute'
export type AggregationShowType = 'table' | 'chart' | 'linear-chart'

export type Aggregation = {
	field: string
	fn: SeqapiV1AggregationFuncDto
	width?: number
	updatedAt?: Date
	height?: number
	groupBy?: string
	quantiles?: number[]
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
}

export type AggregationView = AggregationEntry & { result?: AggregationResult }

export type SaveAggregationBody = {
	field: string
	groupBy?: string
	fn: SeqapiV1AggregationFuncDto
	index: number
	quantiles?: number[]
	shouldIgnorUpdate?: boolean
	query?: string
	from?: Duration
	to?: Duration
	rangeType?: RangeType
	showType?: AggregationShowType
	total?: number
}
