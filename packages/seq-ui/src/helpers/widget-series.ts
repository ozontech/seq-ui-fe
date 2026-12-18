import type { AggregationConfig, AggregationMetric } from '#seq-ui/types/aggregations'
import type { AggregationTSData } from '#seq-ui/normalizers/aggregations'

export function metricFields({ field, fn, groupBy, quantiles, bucketRate }: AggregationMetric): AggregationMetric {
  return { field, fn, groupBy, quantiles, bucketRate }
}

export function widgetMetrics(config: AggregationConfig): AggregationMetric[] {
  const first = metricFields(config)
  return config.secondary ? [first, config.secondary] : [first]
}

function metricLabel({ fn, bucketRate, field, groupBy }: AggregationMetric) {
  const rate = bucketRate ? ' per ' + bucketRate : ''
  return fn + rate + ' (' + (field || groupBy) + ')'
}

export function widgetLabel(config: AggregationConfig) {
  return widgetMetrics(config).map(metricLabel).join(' + ')
}

// Keep distinct series even when both calculations use the same bucket name.
export function combinedSeries(config: AggregationConfig, parts: AggregationTSData[]): AggregationTSData {
  const labels = widgetMetrics(config).map(metricLabel)
  return parts.flatMap((data, metricIndex) => data.map(({ name, result }) => ({
    name: (metricIndex + 1) + '. ' + labels[metricIndex] + (name ? ' · ' + name : ''),
    result, metricIndex,
  })))
}

// Some sources store a flat list with one record per calculation. Combine
// only pairs with an explicit matching ID. Never infer groups by field/title.
export function widgetGroups(layout: AggregationConfig[]) {
  const ids = new Map<string, number[]>()
  layout.forEach(({ widgetId }, index) => {
    if (!widgetId) return
    const members = ids.get(widgetId) ?? []
    members.push(index)
    ids.set(widgetId, members)
  })
  return layout.flatMap((config, index) => {
    const members = config.widgetId && ids.get(config.widgetId)
    if (!members || members.length !== 2 || members.some(i =>
      layout[i].showType !== 'linear-chart' || layout[i].secondary,
    )) return [{ config, indexes: [index] }]
    if (members[0] !== index) return []
    return [{ config: { ...config, secondary: metricFields(layout[members[1]]) }, indexes: members }]
  })
}
