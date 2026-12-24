import assert from 'node:assert/strict'
import { test } from 'node:test'
import { deferred } from './fixture.mjs'
import { jiti, setup } from './setup.mjs'

const { effectScope, ref } = await jiti.import('vue')
const { useLogSearch } = await jiti.import('#seq-ui/composables/search/use-log-search')
const { aggregationBatchLimit } = await jiti.import('#seq-ui/api/search-limits')
const settle = () => new Promise(resolve => setImmediate(resolve))
const widgets = (...fields) => fields.map(field => ({ field, fn: 'count' }))

function fixture(t, getLimits) {
  const { api } = setup(1)
  const scope = effectScope()
  t.after(() => scope.stop())
  const calls = []
  api.getLimits = getLimits
  api.fetchAggregationsChunk = async ({ query, aggs, timeseries }) => {
    const fields = aggs.map(item => item.field)
    calls.push({ query, fields, timeseries })
    return { data: fields.map(name => ({ aggregation: [{ name, result: 1 }], total: 1 })) }
  }
  const contextKey = ref('a')
  const search = scope.run(() => useLogSearch({ getClient: () => api, contextKey }))
  return { search, controls: search.aggregations, calls, contextKey }
}

test('rows and five charts share one limits request, and batches respect the server ceiling', async t => {
  let requests = 0
  const { search, controls, calls } = fixture(t, async () => {
    requests++
    return { maxSearchLimit: 20, maxAggregationsPerRequest: 2 }
  })
  search.submitSearch('applied')
  await settle()
  search.setQuery('draft')
  const fields = ['a', 'b', 'c', 'd', 'e']
  await controls.setAggregations(widgets(...fields))
  assert.equal(requests, 1)
  assert.deepEqual(calls.map(call => call.fields), [['a', 'b'], ['c', 'd'], ['e']])
  assert.ok(calls.every(call => call.query === 'applied'))
  assert.deepEqual(controls.widgets.value.map(item => item.result.data[0].name), fields)
})

test('a host can lower the batch size, and limits also apply to time series', async t => {
  const { search, controls, calls } = fixture(t, async () => ({ maxAggregationsPerRequest: 3 }))
  controls.setLimit(1)
  search.submitSearch('applied')
  await controls.setAggregations(widgets('one', 'two').map(item => ({ ...item, showType: 'linear-chart' })))
  assert.deepEqual(calls.map(call => call.fields), [['one'], ['two']])
  assert.ok(calls.every(call => call.timeseries))
})

test('a late limits reply cannot dispatch work after replacement or deletion', async t => {
  const first = deferred()
  const second = deferred()
  let requests = 0
  const { search, controls, calls, contextKey } = fixture(t, () => ++requests === 1 ? first.promise : second.promise)
  controls.setAggregations(widgets('one', 'two', 'three'))
  search.submitSearch('original')
  contextKey.value = 'b'
  await settle()
  assert.equal(requests, 2)
  controls.deleteAggregation(1)
  first.resolve({ maxAggregationsPerRequest: 1 })
  await settle()
  assert.deepEqual(calls, [])
  second.resolve({ maxAggregationsPerRequest: 2 })
  await settle()
  assert.deepEqual(calls.map(call => call.fields), [['one', 'three']])
})

test('a single refresh does not wait for limits or repeat when the shared lookup resolves', async t => {
  const limits = deferred()
  const { search, controls, calls } = fixture(t, () => limits.promise)
  controls.setAggregations(widgets('one', 'two'))
  search.submitSearch('applied')
  await controls.refresh(controls.widgets.value[0].id)
  assert.deepEqual(calls.map(call => call.fields), [['one']])
  limits.resolve({ maxAggregationsPerRequest: 1 })
  await settle()
  assert.deepEqual(calls.map(call => call.fields), [['one'], ['two']])
})

test('unknown, invalid and failed limits fall back to one aggregation, then retry on the next run', async () => {
  for (const max of [undefined, 0, -1, '4', NaN, 1.5, Infinity]) {
    assert.equal(await aggregationBatchLimit({ getLimits: async () => ({ maxAggregationsPerRequest: max }) }), 1)
  }
  assert.equal(await aggregationBatchLimit({}), 1)
  let calls = 0
  const source = { getLimits: async () => {
    if (!calls++) throw new Error('unavailable')
    return { maxAggregationsPerRequest: 4 }
  } }
  assert.equal(await aggregationBatchLimit(source), 1)
  assert.equal(await aggregationBatchLimit(source), 4)
})
