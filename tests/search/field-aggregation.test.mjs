import assert from 'node:assert/strict'
import { test } from 'node:test'
import { jiti, setup } from './setup.mjs'

const { effectScope } = await jiti.import('vue')
const { createRouter, createMemoryHistory } = await jiti.import('vue-router')
const { useLogSearch } = await jiti.import('#seq-ui/composables/search/use-log-search')
const { createSearchNavigation, standaloneCodec } = await jiti.import('#seq-ui/composables/search/use-search-route')
const settle = () => new Promise(resolve => setImmediate(resolve))

test('top values append a count by field to the applied search without rerunning logs', async t => {
  const { api, http, calls } = setup(1)
  const requests = []
  const adapter = http.defaults.adapter
  http.defaults.adapter = async config => {
    if (config.url !== '/seqapi/v1/aggregation') return adapter(config)
    const body = JSON.parse(config.data)
    requests.push(body)
    const aggregations = body.aggregations.map(({ field }) => ({
      buckets: field === 'service'
        ? [{ key: 'api', value: 8 }, { key: 'worker', value: 2 }]
        : [{ key: 'error', value: 10 }],
    }))
    return { data: { aggregations }, status: 200, statusText: 'OK', headers: {}, config }
  }

  const router = createRouter({ history: createMemoryHistory(), routes: [{ path: '/', name: 'logs', component: {} }] })
  const previous = { field: 'level', fn: 'count' }
  await router.push({ path: '/', query: { q: 'applied', from: '900', to: '60', ag: JSON.stringify(previous) } })
  const scope = effectScope()
  t.after(() => scope.stop())
  let now = Date.parse('2026-01-01T10:00:00Z')
  const search = scope.run(() => useLogSearch({
    getClient: () => api, now: () => now, navigation: createSearchNavigation(router),
  }))
  await settle()
  const run = search.run.value
  const first = search.aggregations.widgets.value[0]
  assert.equal(first.result.phase, 'ready')
  now += 60_000
  search.setQuery('draft')
  await search.aggregations.showTopValues('service')
  await settle()

  assert.equal(search.run.value, run)
  assert.equal(search.draft.value, 'draft')
  assert.equal(calls.filter(call => call.path.endsWith('/search')).length, 1)
  assert.equal(requests.length, 2)
  const { query, from, to, aggregations } = requests[1]
  assert.deepEqual({ query, from, to }, { query: 'applied', from: run.from, to: run.to })
  assert.equal(aggregations.length, 1)
  assert.equal(aggregations[0].field, 'service')
  assert.equal(aggregations[0].agg_func, 'count')
  assert.equal(aggregations[0].group_by, undefined)
  const [retained, added] = search.aggregations.widgets.value
  assert.equal(retained.id, first.id)
  assert.equal(retained.result, first.result)
  assert.deepEqual(added.result.data.map(({ name, result }) => [name, result]), [['api', 8], ['worker', 2]])

  const link = standaloneCodec.decode(router.currentRoute.value.query)
  assert.equal(link.expression, 'applied')
  assert.deepEqual(link.range, { from: 900, to: 60 })
  assert.deepEqual(link.widgets.aggregations, [previous, { field: 'service', fn: 'count' }])
})
