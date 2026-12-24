import type { SeqapiV1AggregationFuncDto } from '#seq-ui/api/generated/seq-ui-server'
import type { AggregationShowType } from '#seq-ui/types/aggregations'
import type { Duration } from '#seq-ui/types/duration'

export type MetricForm = {
  fn?: SeqapiV1AggregationFuncDto
  field?: string
  groupBy?: string
  quantiles: string[]
  bucketRate: string
}

export type AggregationForm = MetricForm & {
  type: AggregationShowType
  widgetName: string
  secondary?: MetricForm
  isIndependent: boolean
  query: string
  from: Duration
  to: Duration
}

export type MetricErrors = Partial<Record<keyof MetricForm, boolean>>
export type AggregationFormErrors = MetricErrors & { secondary?: MetricErrors }
