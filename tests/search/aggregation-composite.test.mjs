import assert from 'node:assert/strict'
import { test } from 'node:test'
import { jiti } from './setup.mjs'

const { effectScope, shallowRef } = await jiti.import('vue')
const { useAggregations } = await jiti.import('#seq-ui/composables/aggregations')
const { standaloneCodec } = await jiti.import('#seq-ui/composables/search/use-search-route')
const { getAggregationForm, getAggregation, validateAggregationForm } =
  await jiti.import('#seq-ui/components/aggregation-drawer/helpers')
const range = { from: '2026-01-01T10:00:00Z', to: '2026-01-01T11:00:00Z' }
const config = {
  fn: 'avg', field: 'duration', groupBy: 'service', showType: 'linear-chart', width: 8, height: 425,
  secondary: { fn: 'count', field: 'service', bucketRate: '5m' }, widgetName: 'Requests', widgetId: 'old-id',
}

test('forms, preview and search links reject invalid calculations on either side of a chart', async () => {
  const bad = [
    { ...config, fn: 'unique' },
    { ...config, fn: 'sum', field: '' },
    { ...config, groupBy: undefined },
    { ...config, secondary: { fn: 'sum', field: 'duration' } },
    { ...config, secondary: { fn: 'count', field: 'service', bucketRate: 'oops' } },
    { ...config, secondary: { fn: 'sum', groupBy: 'region', field: ' ' } },
    { ...config, secondary: { fn: 'unique', field: 'worker' } },
    { ...config, showType: 'chart' },
  ]
  const scope = effectScope()
  const { controls } = scope.run(() => useAggregations(shallowRef({})))
  for (const input of bad) {
    assert.ok(Object.values(validateAggregationForm(getAggregationForm(input))).some(Boolean))
    assert.deepEqual(standaloneCodec.decode({ ag: JSON.stringify(input) }).widgets.aggregations, [])
    await controls.previewAggregation(input)
    assert.equal(controls.preview.value, undefined)
    await controls.addAggregation(input)
  }
  assert.deepEqual(controls.widgets.value, [])
  scope.stop()
})

function fixture(t, limit = 2) {
  const scope = effectScope()
  t.after(() => scope.stop())
  const calls = []
  const active = shallowRef({
    run: { ...range, requestQuery: 'logs' }, signal: new AbortController().signal,
    aggregationLimit: Promise.resolve(limit),
    client: { async fetchAggregationsChunk({ aggs, timeseries, query }) {
      calls.push({ aggs, timeseries, query })
      return { data: aggs.map(({ fn }) => ({
        aggregation: [{ name: 'api', result: [{ timestamp: 1, value: fn === 'count' ? 7 : 3 }] }], total: 1,
      })) }
    } },
  })
  const { controls } = scope.run(() => useAggregations(active))
  return { controls, calls, active }
}

test('a compound widget keeps its layout across edits, route restoration, and refresh', async t => {
  const { controls, calls } = fixture(t)
  await controls.addAggregation(config)
  const first = controls.widgets.value[0]
  assert.equal(controls.widgets.value.length, 1)
  assert.equal(first.result.total, 2)
  assert.deepEqual(first.result.data.map(item => item.name), ['1. avg (duration) · api', '2. count per 5m (service) · api'])
  assert.equal(calls.length, 1)
  assert.deepEqual(calls[0].aggs.map(item => item.fn), ['avg', 'count'])
  assert.ok(calls[0].timeseries)
  const form = getAggregationForm(first.config)
  assert.ok(!Object.values(validateAggregationForm(form)).some(Boolean))
  form.widgetName = 'Renamed'
  await controls.saveAggregation(getAggregation(form, 0))
  assert.equal(calls.length, 1)
  assert.equal(controls.widgets.value[0].result, first.result)
  const encoded = standaloneCodec.encodeWidgets({ histogram: false, aggregations: controls.aggregations.value }, 'logs')
  assert.deepEqual(standaloneCodec.decode(encoded).widgets.aggregations, [{ ...config, widgetName: 'Renamed' }])
  await controls.refresh(first.id)
  assert.equal(calls.length, 2)
  form.secondary = undefined
  await controls.saveAggregation(getAggregation(form, 0))
  assert.equal(calls.length, 3)
  assert.equal(calls[2].aggs.length, 1)
  assert.equal(controls.widgets.value[0].result.data[0].name, 'api')
})

test('a chart split by server limits retains successful series and warns if its second calculation fails', async t => {
  const { controls, active } = fixture(t, 1)
  const seen = []
  active.value.client.fetchAggregationsChunk = async ({ aggs }) => {
    seen.push(aggs.map(item => item.fn))
    if (aggs[0].fn === 'count') throw new Error('Timeout')
    return { data: [{ aggregation: [{ name: 'api', result: [] }], total: 1 }] }
  }
  await controls.addAggregation(config)
  assert.deepEqual(seen, [['avg'], ['count']])
  const { result } = controls.widgets.value[0]
  assert.match(result.warning, /Calculation 2 failed. Timeout/)
  assert.equal(result.total, 1)
  assert.equal(result.data[0].metricIndex, 0)
})
