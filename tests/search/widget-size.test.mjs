import assert from 'node:assert/strict'
import { test } from 'node:test'
import { jiti } from './setup.mjs'

const { gridColumns, widgetSize, dragSize, resizeBy } = await jiti.import('#seq-ui/components/widget/size')
const { useAggregations } = await jiti.import('#seq-ui/composables/aggregations')
const { standaloneCodec } = await jiti.import('#seq-ui/composables/search/use-search-route')
const { effectScope, shallowRef } = await jiti.import('vue')

test('aggregation sizes follow the available grid and clamp dimensions from a shared link', () => {
  assert.deepEqual([1440, 1000, 480].map(gridColumns), [12, 8, 4])
  assert.deepEqual(widgetSize({}), { width: 4, height: 330 })
  assert.equal(widgetSize({}, true).height, 650)
  assert.deepEqual(widgetSize({ width: 500, height: -30 }), { width: 12, height: 330 })
  assert.deepEqual(widgetSize({ width: -1, height: 1e9 }), { width: 4, height: 2000 })
})

test('drag and keyboard steps agree, and a narrow view preserves the saved width', () => {
  const start = { width: 4, height: 330 }
  // Four columns of 84 pixels and three 16-pixel gaps.
  assert.deepEqual(dragSize(start, 12, 384, 49, 24), start)
  assert.deepEqual(dragSize(start, 12, 384, 180, 90), resizeBy(start, 12, 2, 2))
  assert.deepEqual(resizeBy(start, 12, 2, 2), { width: 6, height: 430 })
  assert.deepEqual(resizeBy(start, 8, 12, -1), { width: 8, height: 330 })
  const wide = { width: 10, height: 430 }
  assert.deepEqual(resizeBy(wide, 4, 1, -1), { width: 10, height: 380 })
  assert.equal(resizeBy(wide, 8, -1, 0).width, 7)
})

test('saving or resetting an aggregation size round-trips through ag without reloading data', async t => {
  const state = effectScope()
  t.after(() => state.stop())
  let requests = 0
  const active = shallowRef({
    run: { requestQuery: 'logs', from: '2026-01-01T10:00:00Z', to: '2026-01-01T10:05:00Z' },
    signal: new AbortController().signal,
    client: { async fetchAggregationsChunk() {
      requests++
      return { data: [{ aggregation: [{ name: 'api', result: 2 }], total: 2 }] }
    } },
  })
  const { controls } = state.run(() => useAggregations(active))
  const config = { field: 'service', fn: 'count', showType: 'chart', query: 'custom' }
  await controls.pushAggregation(config)
  const original = controls.widgets.value[0]
  function fromLink() {
    const query = standaloneCodec.encodeWidgets({ histogram: false, aggregations: controls.aggregations.value }, 'logs')
    return standaloneCodec.decode(query).widgets.aggregations[0]
  }
  const patch = { field: config.field, fn: config.fn, index: 0 }
  controls.updateAggregation({ ...patch, width: 7, height: 530 })
  assert.deepEqual(fromLink(), { ...config, width: 7, height: 530 })
  controls.updateAggregation({ ...patch, width: undefined, height: undefined })
  assert.deepEqual(fromLink(), config)
  assert.equal(controls.widgets.value[0].id, original.id)
  assert.equal(controls.widgets.value[0].result, original.result)
  assert.equal(requests, 1)
})
