import assert from 'node:assert/strict'
import { test } from 'node:test'
import { jiti } from './setup.mjs'

const { effectScope, shallowRef } = await jiti.import('vue')
const { useAggregations } = await jiti.import('#seq-ui/composables/aggregations')
const { useHistogram } = await jiti.import('#seq-ui/composables/use-histogram')
const { SeqUiServerService } = await jiti.import('#seq-ui/api/services/seq-ui-server')

test('an embedded histogram distinguishes no result, zero, a partial sum and a complete retry', () => {
  const histogram = useHistogram(shallowRef())
  const { total, state } = histogram.controls
  histogram.visible.value = true
  assert.equal(total.value, undefined)
  assert.equal(histogram.beginEmbedded(), true)
  histogram.finishEmbedded({ y: [0, 0] })
  assert.equal(total.value, 0)
  histogram.clear()
  histogram.beginEmbedded()
  histogram.finishEmbedded({ y: [2, 3] }, true)
  assert.equal(state.value.partial, true)
  assert.equal(total.value, 5)
  assert.equal(histogram.beginEmbedded(), true)
  assert.equal(total.value, undefined)
  histogram.finishEmbedded({ y: [2, 3, 4] })
  assert.equal(total.value, 9)
  assert.ok(!state.value.partial)
  histogram.clear()
  histogram.beginEmbedded()
  histogram.finishEmbedded()
  assert.equal(total.value, undefined)
})

test('separate histogram refresh preserves both partial signals and never reports a failed response as zero', async () => {
  const histogram = { buckets: [{ key: '1767261600000', docCount: '9' }, { key: '1767261630000', docCount: '3' }] }
  let data = { histogram, partialResponse: true }
  const client = new SeqUiServerService({ request: async () => ({ data }) })
  const active = shallowRef({
    client, run: { requestQuery: 'q', from: '2026-01-01T10:00:00Z', to: '2026-01-01T10:05:00Z' },
  })
  const chart = useHistogram(active)
  chart.visible.value = true
  const { fetchHistogram, state, total, error } = chart.controls
  await fetchHistogram()
  assert.equal(state.value.partial, true)
  assert.equal(total.value, 12)
  data = { histogram, error: { code: 'ERROR_CODE_PARTIAL_RESPONSE' } }
  await fetchHistogram()
  assert.equal(state.value.partial, true)
  assert.equal(total.value, 12)
  data = { error: { code: 'ERROR_CODE_INTERNAL', message: 'failed' } }
  await fetchHistogram()
  assert.equal(error.value, true)
  assert.equal(total.value, undefined)
  data = { histogram: { buckets: [] } }
  await fetchHistogram()
  assert.equal(total.value, 0)
  assert.ok(!state.value.partial)
})

test('deletion by local ID follows a moved widget and ignores a vanished target, even for duplicate configs', t => {
  const scope = effectScope()
  t.after(() => scope.stop())
  const { controls } = scope.run(() => useAggregations(shallowRef()))
  const config = { field: 'service', fn: 'count', widgetId: 'shared', widgetName: 'Traffic' }
  controls.setAggregations([config, config], false)
  const [first, second] = controls.widgets.value
  const confirm = () => controls.deleteAggregation(first.id)
  controls.move(first.id, 1)
  assert.deepEqual(controls.widgets.value.map(widget => widget.id), [second.id, first.id])
  confirm()
  assert.deepEqual(controls.widgets.value.map(widget => widget.id), [second.id])
  confirm()
  assert.deepEqual(controls.widgets.value.map(widget => widget.id), [second.id])
  controls.deleteAggregation(0)
  assert.deepEqual(controls.widgets.value, [])
})

const { delayedWidgets, delayedWarning, partialDelayedResult } = await jiti.import('#seq-ui/normalizers/delayed-result')
const { countUnit, savedChartData } = await jiti.import('#seq-ui/components/aggregations/data')
const { getYValues } = await jiti.import('#seq-ui/vendor/charts/components/base-chart/utils.js')

test('a saved partial flag without an error is still a visible warning', () => {
  for (const task of [
    { response: { partialResponse: true } },
    { error: { code: 'ERROR_CODE_PARTIAL_RESPONSE' } },
    { response: { error: { code: 'ERROR_CODE_PARTIAL_RESPONSE', message: 'Missing shard' } } },
  ]) {
    assert.equal(partialDelayedResult(task), true)
    assert.match(delayedWarning(task), /Partial results/)
  }
  assert.equal(delayedWarning({ response: { partialResponse: false, error: { code: 'ERROR_CODE_NO' } } }), '')
})

test('a saved composite uses its own steps and all returned timestamps without a dense time grid', () => {
  const from = '2026-01-01T00:00:00.500Z'
  const to = '2027-01-01T00:00:00.500Z'
  const start = Date.parse(from) / 1000
  const task = {
    request: {
      from, to, aggregations: ['10s', '1000ms'].map(interval => ({ field: 'host', agg_func: 'count', interval })),
    },
    meta: JSON.stringify([{ widgetId: 'same' }, { widgetId: 'same' }]),
    response: {
      aggregations_ts: [[31, 1], [1, 2, 3]].map(offsets => ({
        data: { result: [{
          metric: { host: 'server' },
          values: offsets.map(offset => ({ timestamp: Math.floor(start) + offset, value: offset })),
        }] },
      })),
    },
  }
  const { widgets: [widget] } = delayedWidgets(task)
  assert.equal(countUnit(widget.config, widget.savedIntervals[0]), ' (cnt/10s)')
  assert.equal(countUnit(widget.config.secondary, widget.savedIntervals[1]), ' (cnt/s)')
  assert.equal(countUnit({ ...widget.config, bucketRate: '5m' }, widget.savedIntervals[0]), ' (cnt/5m)')
  const [first, second] = savedChartData(widget.data, from, to)
  const x = first.dataset.map(point => point.timestamp)
  assert.deepEqual(x, [start, start + 0.5, start + 1.5, start + 2.5, start + 30.5, Date.parse(to) / 1000])
  assert.deepEqual(getYValues(first.dataset, x), [null, 1, null, null, 31, null])
  assert.deepEqual(getYValues(second.dataset, x), [null, 1, 2, 3, null, null])
  assert.deepEqual(widget.data[0].result.map(point => point.value), [31, 1])
})

test('all 900 saved minutes survive display over a whole day including zero-valued samples', () => {
  const from = '2026-01-01T00:00:00Z'
  const result = Array.from({ length: 900 }, (_, value) => ({
    timestamp: Date.parse(from) / 1000 + value * 60, value,
  }))
  const [series] = savedChartData([{ name: 'api', result }], from, '2026-01-02T00:00:00Z')
  const axis = series.dataset.map(point => point.timestamp)
  assert.deepEqual(getYValues(series.dataset, axis).filter(value => value != null), result.map(point => point.value))
})
