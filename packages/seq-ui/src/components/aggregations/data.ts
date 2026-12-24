import type { AggregationData, AggregationTSData } from '#seq-ui/normalizers/aggregations'
import type { AggregationMetric } from '#seq-ui/types/aggregations'
import type { LinearChartData } from '#seq-ui/vendor/charts'
import { SeqapiV1AggregationFuncDto } from '#seq-ui/api/generated/seq-ui-server'
import { isTimeseriesAggregation } from '#seq-ui/helpers/aggregations'
import { msToShortUnits } from '#seq-ui/helpers/duration'
import { getDecimalPercent } from '#seq-ui/helpers/percents'
import { downloadBlob } from '#seq-ui/helpers/download-file'

export const SERIES_LIMIT = 1000
const OTHER_LIMIT = 50

function csvCell(value: string | number) {
  const text = String(value)
  return /[",\r\n]/.test(text) ? '"' + text.replaceAll('"', '""') + '"' : text
}

export function bucketCsv(rows: AggregationData, metric: AggregationMetric) {
  const columns = rows.reduce((n, row) => Math.max(n, row.quantiles?.length ?? 0), metric.quantiles?.length ?? 0)
  const quantiles = Array.from({ length: columns }, (_, i) => 'quantile ' + (metric.quantiles?.[i] ?? i + 1))
  const labels = [metric.groupBy || metric.field, 'value', ...quantiles]
  return [
    labels.map(csvCell).join(','),
    ...rows.map(row => [csvCell(row.name), row.result, ...quantiles.map((_, i) => row.quantiles?.[i])].join(',')),
  ].join('\r\n')
}

export function aggregationDownload(name: string, data: AggregationData | AggregationTSData, metric: AggregationMetric) {
  const filename = name.replace(/[\\/:*?"<>|]/g, '_').slice(0, 120) || 'aggregation'
  if (isTimeseriesAggregation(data)) return {
    format: 'JSON' as const,
    run: () => downloadBlob(new Blob([JSON.stringify(data)], { type: 'application/json' }), filename + '.json'),
  }
  return {
    format: 'CSV' as const,
    run: () => downloadBlob(new Blob([bucketCsv(data, metric)], { type: 'text/csv;charset=utf-8' }), filename + '.csv'),
  }
}

export function countUnit(metric: AggregationMetric, step?: number | string) {
  if (metric.fn !== SeqapiV1AggregationFuncDto.AfCount) return ''
  const milliseconds = typeof step === 'string' && /^\d+ms$/.test(step) ? Number(step.slice(0, -2)) : step
  const rate = metric.bucketRate || (typeof milliseconds === 'number' ? msToShortUnits(milliseconds) : milliseconds)
  return rate ? ' (cnt/' + rate.replace(/^1([smhd])$/, '$1') + ')' : ''
}

// Without timeParams the chart reads the X axis from its first series. Use
// the union of actual timestamps, including offset or differently spaced
// series. Padding the first series only avoids a range / step sized grid.
export function savedChartData(data: AggregationTSData, from?: string | null, to?: string | null): LinearChartData[] {
  if (!data.length) return []
  const axis = new Set<number>()
  for (const date of [from, to]) {
    if (date && Number.isFinite(Date.parse(date))) axis.add(Date.parse(date) / 1000)
  }
  const series: LinearChartData[] = data.map(({ name, result }, index) => {
    const dataset = result.filter(({ timestamp }) => Number.isFinite(Number(timestamp)))
      .sort((a, b) => a.timestamp - b.timestamp)
    for (const point of dataset) axis.add(Number(point.timestamp))
    return { id: String(index), label: name, dataset }
  })
  const values = new Map(series[0].dataset.map(point => [Number(point.timestamp), point.value]))
  series[0].dataset = [...axis].sort((a, b) => a - b).map(timestamp => ({
    timestamp, value: values.get(timestamp) ?? null,
  }))
  return series
}

export function pieSegments(data: AggregationData, total: number) {
  const main: AggregationData = []
  const other: AggregationData = []
  let sum = 0
  for (const item of data) {
    if (total > 0 && (getDecimalPercent(item.result, total) ?? 0) <= 1) {
      other.push(item)
      sum += item.result
    } else {
      main.push(item)
    }
  }
  const combined = { name: 'other', result: sum }
  if (other.length) main.push(combined)
  other.sort((a, b) => b.result - a.result)
  const details = other.slice(0, OTHER_LIMIT)
  if (other.length > OTHER_LIMIT) {
    const result = other.slice(OTHER_LIMIT).reduce((total, row) => total + row.result, 0)
    details.push({ name: 'Remaining (' + (other.length - OTHER_LIMIT) + ')', result })
  }
  return { main, details, combined }
}
