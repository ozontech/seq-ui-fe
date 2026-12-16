import { equals, pick } from 'ramda'
import { countRate } from '#seq-ui/helpers/linear-series'
import { supportsFunction } from '#seq-ui/composables/search/widget-config'
import { SeqapiV1AggregationFuncDto as Fn } from '#seq-ui/api/generated/seq-ui-server'
import { isEmptyDuration } from '#seq-ui/helpers/duration'
import type { Aggregation, AggregationMetric, AggregationShowType, SaveAggregationBody } from '#seq-ui/types/aggregations'
import type { AggregationForm, AggregationFormErrors, MetricForm } from './types'

export function metricForm(metric?: AggregationMetric): MetricForm {
  return {
    fn: metric?.fn ?? Fn.AfCount,
    field: metric?.field,
    groupBy: metric?.groupBy,
    bucketRate: metric?.bucketRate ?? '',
    quantiles: metric?.quantiles?.map(String) ?? [],
  }
}

export function getAggregationForm(aggregation?: Aggregation): AggregationForm {
  const { query, from, to, showType, widgetName, secondary } = aggregation ?? {}
  return {
    ...metricForm(aggregation),
    type: showType ?? 'table',
    widgetName: widgetName ?? '',
    secondary: secondary && metricForm(secondary),
    isIndependent: !!query || !isEmptyDuration(from) || !isEmptyDuration(to),
    query: query ?? '',
    from: from ?? {},
    to: to ?? {},
  }
}

export const validateQuantile = (value: string) => {
  const num = Number(value)
  return !Number.isFinite(num) || num > 0.99 || num < 0.01
}

function metricErrors(metric: MetricForm, type: AggregationShowType) {
  const count = metric.fn === Fn.AfCount
  return {
    fn: !supportsFunction(metric.fn, type),
    bucketRate: count && type === 'linear-chart' && !!metric.bucketRate && !countRate(metric.fn, type, metric.bucketRate),
    field: !metric.field?.trim(),
    groupBy: !count && !metric.groupBy?.trim(),
    quantiles: metric.fn === Fn.AfQuantile && (!metric.quantiles.length || metric.quantiles.some(validateQuantile)),
  }
}

export function validateAggregationForm(form: AggregationForm): AggregationFormErrors {
  const errors: AggregationFormErrors = metricErrors(form, form.type)
  if (form.secondary) {
    const other = metricErrors(form.secondary, form.type)
    if (form.type !== 'linear-chart') other.fn = true
    if (Object.values(other).some(Boolean)) errors.secondary = other
  }
  return errors
}

function readMetric(form: MetricForm, type: AggregationShowType): AggregationMetric {
  const { fn = Fn.AfCount, field = '', groupBy, quantiles, bucketRate } = form
  return {
    fn, field, groupBy: fn === Fn.AfCount ? undefined : groupBy,
    quantiles: fn === Fn.AfQuantile ? quantiles.map(Number) : undefined,
    bucketRate: countRate(fn, type, bucketRate),
  }
}

export function getAggregation(form: AggregationForm, index: number): SaveAggregationBody {
  const { type, query, from, to, isIndependent, secondary, widgetName } = form
  return {
    ...readMetric(form, type),
    index, showType: type, widgetName: widgetName.trim() || undefined,
    secondary: secondary && readMetric(secondary, type),
    ...isIndependent ? { query, from, to } : {},
  }
}

const fields: Array<keyof Aggregation> = [
  'showType', 'fn', 'bucketRate', 'field', 'groupBy', 'quantiles', 'query', 'from', 'to', 'widgetName', 'secondary',
]

export function isEqualAggregations(a?: Aggregation, b?: Aggregation) {
  return equals(a && pick(fields, a), b && pick(fields, b))
}
