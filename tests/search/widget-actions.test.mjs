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
