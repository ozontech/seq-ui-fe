import assert from 'node:assert/strict'
import { test } from 'node:test'
import { deferred, makeEvents } from './fixture.mjs'
import { jiti } from './setup.mjs'

const { effectScope, ref } = await jiti.import('vue')
const { configureSeqUi } = await jiti.import('#seq-ui/adapters')
const { useDelayedResult } = await jiti.import('#seq-ui/composables/delayed/result')
const { delayedWidgets, delayedWarning } = await jiti.import('#seq-ui/normalizers/delayed-result')
const settle = () => new Promise(resolve => setImmediate(resolve))
const first = '00000000-0000-4000-8000-000000000001'
const second = '00000000-0000-4000-8000-000000000002'
const events = makeEvents(3)
const task = {
  status: 'done',
  request: { query: 'level:error', with_docs: true, size: 2 },
  expires_at: '2099-01-01T10:00:00Z',
  response: { events: events.slice(0, 1), total: '3' },
}

function fixture(t) {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const calls = []
  const id = ref(first)
  const user = ref({ name: 'tester' })
  configureSeqUi({
    auth: { user },
    http: Service => new Service({
      post(path, body, { signal }) {
        const request = { ...deferred(), body, signal, path }
        calls.push(request)
        return request.promise
      },
    }),
  })
  const scope = effectScope()
  t.after(() => {
    scope.stop()
    assert.ok(calls.every(call => call.path === '/seqapi/v1/async_search/fetch'))
  })
  const result = scope.run(() => useDelayedResult(() => id.value))
  return { calls, id, result, scope, user }
}

test('loads saved rows only, retries the same failed offset, respects the saved size and resets offset on sort', async t => {
  const { calls, result } = fixture(t)
  assert.deepEqual(calls[0].body, { search_id: first, offset: 0, order: 'desc', limit: 100 })
  calls[0].resolve({ data: task })
  await settle()
  assert.equal(result.rows.value[0].message, 'Row 0')
  const more = result.loadMore()
  await result.loadMore()
  assert.equal(calls.length, 2)
  assert.equal(calls[1].body.offset, 1)
  calls[1].reject(new Error('Network failed'))
  await more
  assert.ok(result.error.value)
  assert.equal(result.rows.value.length, 1)
  assert.equal(result.hasMore.value, false)
  const retry = result.retry()
  assert.deepEqual(calls[2].body, calls[1].body)
  calls[2].resolve({ data: { ...task, response: { events: events.slice(1, 2), total: '3' } } })
  await retry
  assert.deepEqual(result.rows.value.map(row => row._id), events.slice(0, 2).map(row => row.id))
  assert.equal(result.hasMore.value, false)
  const sorted = result.sort('asc')
  assert.deepEqual(calls[3].body, { ...calls[0].body, order: 'asc' })
  calls[3].resolve({ data: { ...task, response: { events: events.slice(-1), total: '3' } } })
  await sorted
  assert.equal(result.order.value, 'asc')
  assert.deepEqual(result.rows.value.map(row => row.message), ['Row 2'])
})

test('polls without overlap, stops on completion and discards late results after navigation or disposal', async t => {
  const { calls, id, result, scope } = fixture(t)
  calls[0].resolve({ data: { ...task, status: 'in_progress' } })
  await settle()
  assert.deepEqual(result.rows.value, [])
  t.mock.timers.tick(30_000)
  assert.equal(calls.length, 2)
  id.value = second
  assert.ok(calls[1].signal.aborted)
  assert.equal(calls[2].body.search_id, second)
  calls[2].resolve({ data: task })
  calls[1].resolve({ data: { ...task, status: 'error' } })
  await settle()
  assert.equal(result.task.value.status, 'done')
  t.mock.timers.tick(30_000)
  assert.equal(calls.length, 3)
  void result.refresh()
  scope.stop()
  assert.ok(calls[3].signal.aborted)
  calls[3].resolve({ data: { ...task, status: 'in_progress' } })
  await settle()
  t.mock.timers.tick(30_000)
  assert.equal(calls.length, 4)
})

test('changing order during an append ignores the old page, failed sorting preserves the visible order', async t => {
  const { calls, result } = fixture(t)
  calls[0].resolve({ data: task })
  await settle()
  const append = result.loadMore()
  const sort = result.sort('asc')
  assert.ok(calls[1].signal.aborted)
  calls[2].reject(new Error('timeout'))
  await sort
  calls[1].resolve({ data: { ...task, response: { events: events.slice(-1), total: '3' } } })
  await append
  assert.equal(result.order.value, 'desc')
  assert.deepEqual(result.rows.value.map(row => row.message), ['Row 0'])
  const retry = result.retry()
  assert.deepEqual(calls[3].body, calls[2].body)
  calls[3].resolve({ data: task })
  await retry
  assert.equal(result.order.value, 'asc')
})

test('suppresses documents on failed, canceled, aggregate-only, empty and expired requests', async t => {
  const { calls, result } = fixture(t)
  const cases = [
    { ...task, status: 'error', error: { message: 'Search failed' } },
    { ...task, status: 'canceled' },
    { ...task, request: { ...task.request, with_docs: false } },
    { ...task, response: { total: '0', events: [] } },
    { ...task, expires_at: '2000-01-01T00:00:00Z' },
  ]
  for (const [index, data] of cases.entries()) {
    if (index) void result.refresh()
    calls[index].resolve({ data })
    await settle()
    assert.deepEqual(result.rows.value, [])
    assert.equal(result.hasMore.value, false)
    if (!index) assert.equal(result.warning.value, 'Search failed')
  }
  assert.match(result.error.value, /expired/)
  assert.equal(result.task.value, undefined)
  t.mock.timers.tick(30_000)
  assert.equal(calls.length, cases.length)
})

test('drops results after access loss, deletion in another tab or logout', async t => {
  const { calls, result, user } = fixture(t)
  for (const status of [403, 404, 410, 500]) {
    calls.at(-1).resolve({ data: task })
    await settle()
    assert.equal(result.rows.value.length, 1)
    const more = result.loadMore()
    calls.at(-1).reject({ isAxiosError: true, response: { status, data: { error: 'failed to get async search by id' } } })
    await more
    assert.match(result.error.value, /Access denied|unavailable|expired/)
    assert.equal(result.task.value, undefined)
    assert.equal(result.rows.value.length, 0)
    void result.retry()
  }
  user.value = null
  assert.ok(calls.at(-1).signal.aborted)
})

test('tab focus checks access without unloading documents, suspension and disposal stop polling', async t => {
  const document = new EventTarget()
  globalThis.document = document
  t.after(() => { delete globalThis.document })
  const { calls, result, scope } = fixture(t)
  function visibility(hidden) {
    document.hidden = hidden
    document.dispatchEvent(new Event('visibilitychange'))
  }
  calls[0].resolve({ data: { ...task, status: 'in_progress' } })
  await settle()
  visibility(true)
  t.mock.timers.tick(30_000)
  assert.equal(calls.length, 1)
  visibility(false)
  calls[1].resolve({ data: task })
  await settle()
  const more = result.loadMore()
  calls[2].resolve({ data: { ...task, response: { events: events.slice(1, 2), total: '3' } } })
  await more
  visibility(true)
  visibility(false)
  calls[3].resolve({ data: task })
  await settle()
  assert.equal(result.rows.value.length, 2)
  visibility(true)
  visibility(false)
  calls[4].reject({ isAxiosError: true, response: { status: 404 } })
  await settle()
  assert.match(result.error.value, /unavailable/)
  assert.equal(result.rows.value.length, 0)
  scope.stop()
  visibility(false)
  assert.equal(calls.length, 5)
})

test('matches mixed saved widgets in request order and refuses ambiguous bucket assignments', () => {
  const query = { agg_func: 'count', field: 'service' }
  const input = {
    request: { aggregations: [query, { ...query, interval: '1m' }, { ...query, field: 'host' }] },
    meta: JSON.stringify([{ field: 'wrong', showType: 'chart', width: 8 }, {}, {}]),
    response: {
      histogram: { buckets: [{ key: '2000', docCount: '8' }, { key: '1000', docCount: '3' }] },
      aggregations: [{ buckets: [{ key: 'app', value: 5 }] }, { buckets: [{ key: 'worker', value: 3 }] }],
      aggregations_ts: [{ data: { result: [{ metric: { service: 'api' }, values: [{ timestamp: 1, value: 7 }] }] } }],
    },
  }
  const { widgets, histogram } = delayedWidgets(input)
  assert.deepEqual(histogram, [{ timestamp: 1, value: 3 }, { timestamp: 2, value: 8 }])
  assert.deepEqual(widgets.map(widget => widget.config.showType), ['chart', 'linear-chart', 'table'])
  assert.deepEqual(widgets.map(widget => widget.data[0].name), ['app', 'api', 'worker'])
  assert.equal(widgets[0].config.field, 'service')
  assert.equal(widgets[0].config.width, 8)
  input.response.aggregations.shift()
  const partial = delayedWidgets({ ...input, meta: 'invalid' }).widgets
  assert.ok(partial[0].error && partial[2].error)
  assert.deepEqual(partial[0].data, [])
  assert.equal(partial[1].data[0].result[0].value, 7)
  assert.equal(delayedWarning({ error: { code: 'ERROR_CODE_NO' }, response: { error: { message: 'Partial' } } }), 'Partial')
})

test('saved pagination respects the document cap and leaves visible rows on failed transitions', async t => {
  const { calls, id, result } = fixture(t)
  const { pagination, compare } = result
  const rows = makeEvents(101)
  const firstPage = {
    ...task, request: { ...task.request, size: 101 }, response: { events: rows.slice(0, 100), total: '900' },
  }
  const lastPage = { ...firstPage, response: { events: rows.slice(-1), total: '900' } }
  calls[0].resolve({ data: firstPage })
  await settle()
  const entering = pagination.setMode('pages')
  assert.equal(pagination.isChangingPage.value, true)
  calls[1].resolve({ data: firstPage })
  await entering
  assert.equal(result.hasMore.value, false)
  assert.equal(pagination.totalPages.value, 2)
  compare.toggle(result.rows.value[0])
  await pagination.goToPage(3)
  await result.loadMore()
  assert.equal(calls.length, 2)
  const next = pagination.goToPage(2)
  assert.deepEqual(calls[2].body, { search_id: first, offset: 100, limit: 100, order: 'desc' })
  calls[2].reject(new Error('interrupted'))
  await next
  assert.equal(pagination.displayedPage.value, 1)
  assert.ok(pagination.pageError.value)
  assert.equal(result.rows.value.length, 100)
  const retryError = result.retry()
  assert.deepEqual(calls[3].body, calls[2].body)
  calls[3].resolve({ data: { ...lastPage, response: { events: [], error: { message: 'Page unavailable' } } } })
  await retryError
  assert.equal(pagination.pageError.value, 'Page unavailable')
  assert.equal(result.rows.value.length, 100)
  const retry = result.retry()
  calls[4].resolve({ data: lastPage })
  await retry
  assert.equal(pagination.displayedPage.value, 2)
  assert.equal(result.rows.value.length, 1)
  compare.toggle(result.rows.value[0])
  assert.deepEqual(compare.selected.value.map(item => item.log.message), ['Row 0', 'Row 100'])
  assert.equal(calls.length, 5)
  const sorting = result.sort('asc')
  assert.deepEqual(calls[5].body, { ...calls[2].body, order: 'asc', offset: 0 })
  calls[5].resolve({ data: firstPage })
  await sorting
  assert.equal(pagination.displayedPage.value, 1)
  const leaving = pagination.setMode('scroll')
  calls[6].resolve({ data: firstPage })
  await leaving
  assert.equal(pagination.displayedPage.value, null)
  assert.equal(result.hasMore.value, true)
  id.value = second
  assert.deepEqual(compare.selected.value, [])
})

test('saved widget sizes and order stay attached to duplicate fields across page changes and reset on navigation', async t => {
  const { useSavedLayout } = await jiti.import('#seq-ui/composables/delayed/result-widgets')
  const { calls, id, scope, result } = fixture(t)
  const layout = scope.run(() => useSavedLayout(result.task))
  const config = { field: 'service', agg_func: 'count' }
  const data = {
    ...task, request: { ...task.request, aggregations: [config, config] },
    response: { ...task.response, aggregations: [
      { buckets: [{ key: 'first', value: 10 }] }, { buckets: [{ key: 'second', value: 12 }] },
    ] },
  }
  calls[0].resolve({ data })
  await settle()
  const [, widget] = layout.widgets.value
  layout.move(widget.id, -1)
  layout.resize(widget.id, { height: 380 })
  assert.equal(calls.length, 1)
  assert.equal(layout.widgets.value[0].data[0].name, 'second')
  assert.equal(layout.configs.value[0].height, 380)
  assert.equal(layout.configs.value[1].height, undefined)
  const enter = result.pagination.setMode('pages')
  calls[1].resolve({ data: task })
  await enter
  assert.equal(layout.widgets.value[0].data[0].name, 'second')
  id.value = second
  assert.deepEqual(layout.configs.value, [])
})
