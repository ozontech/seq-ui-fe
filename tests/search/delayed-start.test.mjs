import assert from 'node:assert/strict'
import { test } from 'node:test'
import { deferred } from './fixture.mjs'
import { jiti } from './setup.mjs'

const { effectScope, ref } = await jiti.import('vue')
const { configureSeqUi } = await jiti.import('#seq-ui/adapters')
const { useDelayedStart, buildDelayedRequest } = await jiti.import('#seq-ui/composables/delayed/start')

const id = '7f1dc04e-7b6f-4dc5-8ecc-000000000075'
const input = {
  query: 'service:api', from: '2026-03-01T10:00:00.000Z', to: '2026-03-01T11:00:00.000Z',
  widgets: { histogram: false, aggregations: [] },
}

function fixture(t, onCreated) {
  const calls = []
  const user = ref({ name: 'tester' })
  configureSeqUi({
    auth: { user },
    http: Service => new Service({
      post(path, body, { signal }) {
        const call = { ...deferred(), path, body, signal }
        calls.push(call)
        return call.promise
      },
    }),
  })
  const scope = effectScope()
  t.after(() => scope.stop())
  const state = scope.run(() => useDelayedStart(onCreated))
  return { calls, user, state }
}

test('invalid ranges, empty tasks, document limits and retention are rejected before sending', () => {
  const docs = { ...input, withDocs: true, size: 100000 }
  assert.equal(buildDelayedRequest(docs, 5).retention, '120h')
  assert.throws(() => buildDelayedRequest(input, 1), /Save documents/)
  for (const size of [0, -1, 100001, 1.5, NaN]) {
    assert.throws(() => buildDelayedRequest({ ...docs, size }, 1), /document limit/)
  }
  for (const days of [0, 6, 1.5]) assert.throws(() => buildDelayedRequest(docs, days), /retention/)
  for (const from of [input.to, 'invalid']) {
    assert.throws(() => buildDelayedRequest({ ...docs, from }, 1), /time range/)
  }
})

test('custom widgets require opt-in and use only the shared expression and dates', async t => {
  const { state, calls } = fixture(t, async () => {})
  const chart = { field: 'duration', fn: 'avg', showType: 'linear-chart' }
  state.open({ ...input, retention: 'seconds:172800', widgets: {
    histogram: true, aggregations: [chart, { ...chart, query: 'other' }, { ...chart, from: input.from }],
  } })
  assert.equal(state.form.days, '2')
  assert.equal(state.form.withDocs, false)
  assert.deepEqual(state.form.choices.map(item => item.selected), [true, false, false])
  state.form.choices[1].selected = true
  const created = state.submit()
  const { body } = calls[0]
  assert.equal(body.query, input.query)
  assert.equal(body.from, input.from)
  assert.equal(body.size, 0)
  assert.ok(body.histogram.interval)
  assert.equal(body.aggregations.length, 2)
  assert.ok(body.aggregations.every(agg => agg.interval && !('query' in agg)))
  assert.deepEqual(JSON.parse(body.meta), [chart, chart])
  calls[0].resolve({ data: { search_id: id } })
  await created
})

test('duplicate submissions are ignored and retrying navigation reuses the saved ID', async t => {
  const opened = []
  const { state, calls } = fixture(t, async value => {
    opened.push(value)
    if (opened.length === 1) throw new Error('navigation failed')
  })
  state.open(input)
  const created = state.submit()
  await state.submit()
  assert.equal(calls.length, 1)
  assert.equal(calls[0].body.size, 1000)
  calls[0].resolve({ data: { search_id: id } })
  await created
  assert.match(state.error.value, /was created/)
  await state.submit()
  assert.deepEqual(opened, [id, id])
  assert.equal(calls.length, 1)
  assert.equal(state.isOpen.value, false)
})

test('a late response cannot open a saved result after the account changes', async t => {
  const opened = []
  const { state, user, calls } = fixture(t, async value => opened.push(value))
  state.open(input)
  const created = state.submit()
  user.value = { name: 'other' }
  assert.equal(calls[0].signal.aborted, true)
  calls[0].resolve({ data: { search_id: id } })
  await created
  assert.deepEqual(opened, [])
  assert.equal(state.isOpen.value, false)
  user.value = null
  state.open(input)
  assert.equal(state.isOpen.value, false)
})

test('an uncertain server response leaves the form open without automatic retries', async t => {
  const { state, calls } = fixture(t, async () => {})
  state.open(input)
  const created = state.submit()
  calls[0].reject(new Error('timeout'))
  await created
  assert.match(state.error.value, /Check Delayed requests/)
  assert.equal(calls.length, 1)
  assert.equal(state.isOpen.value, true)
  assert.equal(state.pending.value, false)
})

test('saving an edited or new delayed aggregation only changes the draft and keeps the original layout', async t => {
  const { state, calls } = fixture(t, async () => {})
  const original = { field: 'service', fn: 'count', showType: 'table', height: 380, width: 8 }
  state.open({ ...input, widgets: { histogram: false, aggregations: [original] }, fields: ['worker'] })
  state.editor.edit(0)
  assert.equal(state.editor.selected.value.field, 'service')
  assert.deepEqual(state.editor.fields.value, ['service', 'worker'])
  await state.submit()
  assert.equal(calls.length, 0)
  state.editor.save({ index: 0, field: 'worker', fn: 'count', showType: 'chart' })
  assert.equal(original.field, 'service')
  assert.equal(state.form.choices[0].config.height, 380)
  state.editor.add()
  state.editor.close()
  assert.equal(state.form.choices.length, 1)
  state.editor.add()
  state.editor.save({ index: -1, field: 'latency', fn: 'quantile', groupBy: 'worker', quantiles: [0.95] })
  assert.deepEqual(state.form.choices.map(choice => choice.selected), [true, true])
  assert.equal(calls.length, 0)
  const submitted = state.submit()
  const { body } = calls[0]
  assert.deepEqual(body.aggregations.map(item => item.field), ['worker', 'latency'])
  assert.deepEqual(body.aggregations[1].quantiles, [0.95])
  assert.deepEqual(JSON.parse(body.meta)[0], { ...original, field: 'worker', showType: 'chart' })
  calls[0].resolve({ data: { search_id: id } })
  await submitted
})
