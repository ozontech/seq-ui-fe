import assert from 'node:assert/strict'
import { test } from 'node:test'
import { jiti, setup } from './setup.mjs'

const { effectScope, shallowRef } = await jiti.import('vue')
const { useAggregationResults } = await jiti.import('#seq-ui/composables/search/use-aggregation-results')

const samples = [{ timestamp: 1695637231, value: 3 }]
const run = {
  from: '2023-09-25T09:00:00Z', to: '2023-09-25T10:00:00Z',
  startedAt: Date.parse('2023-09-25T10:00:00Z'), requestQuery: 'applied',
}
const series = { data: { result: [{ metric: { service: 'api' }, values: samples }] } }
const table = { buckets: [{ key: 'api', value: 3 }] }

function fixture(t, endpoint, responses) {
  const { api, http } = setup(0)
  const requests = []
  http.defaults.adapter = async config => {
    requests.push(config.url)
    const data = responses.shift()
    if (data instanceof Error) throw data
    return { data, status: 200, statusText: 'OK', headers: {}, config }
  }
  const active = shallowRef({ run, client: api, signal: new AbortController().signal, aggregationLimit: Promise.resolve(10) })
  const scope = effectScope()
  t.after(() => scope.stop())
  const state = scope.run(() => useAggregationResults(active))
  const showType = endpoint === 'aggregation_ts' ? 'linear-chart' : 'table'
  return async (...fields) => {
    await state.load(fields.map(field => ({ id: field, config: { field, fn: 'count', showType } })), 10)
    assert.equal(requests.pop(), '/seqapi/v1/' + endpoint)
    return fields.map(field => state.results.get(field))
  }
}

for (const [endpoint, item] of [['aggregation', table], ['aggregation_ts', series]]) {
  test(endpoint + ' keeps partial data and clears diagnostics on ERROR_CODE_NO', async t => {
    const load = fixture(t, endpoint, [
      { error: { code: 'ERROR_CODE_PARTIAL_RESPONSE', message: 'One shard timed out.' }, aggregations: [item, null, item] },
      { error: { code: 'ERROR_CODE_NO' }, aggregations: [item] },
    ])
    const [first, missing, last] = await load('service', 'level', 'host')
    assert.equal(first.phase, 'ready')
    assert.equal(first.data[0].name, 'api')
    assert.deepEqual(first.data[0].result, item === series ? samples : 3)
    assert.match(first.warning, /Partial results.*One shard timed out/)
    assert.equal(missing.phase, 'error')
    assert.match(missing.error, /One shard timed out/)
    assert.equal(last.warning, first.warning)
    assert.deepEqual(last.data, first.data)

    const [complete] = await load('service')
    assert.equal(complete.phase, 'ready')
    assert.equal(complete.warning, undefined)
    assert.deepEqual(complete.data, first.data)
  })

  test(endpoint + ' surfaces server and transport errors without rendering stale data', async t => {
    const load = fixture(t, endpoint, [
      { error: { code: 'ERROR_CODE_QUERY_TOO_HEAVY', message: 'Narrow the range.' }, aggregations: [item] },
      { error: 'Legacy error' },
      new Error('Connection lost'),
    ])
    for (const expected of ['Narrow the range.', 'Legacy error', 'Connection lost']) {
      const [result] = await load('service')
      assert.equal(result.phase, 'error')
      assert.equal(result.error, expected)
      assert.equal(result.data, undefined)
    }
  })
}

test('aggregation partialResponse alone warns even for empty buckets', async t => {
  const load = fixture(t, 'aggregation', [{ partialResponse: true, aggregations: [{ buckets: [] }] }])
  const [result] = await load('service')
  assert.equal(result.phase, 'ready')
  assert.deepEqual(result.data, [])
  assert.match(result.warning, /Partial results/)
})
