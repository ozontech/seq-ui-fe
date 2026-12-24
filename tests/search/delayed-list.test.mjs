import assert from 'node:assert/strict'
import { test } from 'node:test'
import { deferred } from './fixture.mjs'
import { jiti } from './setup.mjs'

const { effectScope, nextTick, reactive, ref } = await jiti.import('vue')
const { configureSeqUi } = await jiti.import('#seq-ui/adapters')
const { getDelayedApi, isDelayedId } = await jiti.import('#seq-ui/api/services/delayed')
const { listFilters, searchLoaded, useDelayedList } = await jiti.import('#seq-ui/composables/delayed/list')
const { useDelayedActions } = await jiti.import('#seq-ui/composables/delayed/actions')
const { diskSize, expired, progressPercent } = await jiti.import('#seq-ui/composables/delayed/common')

const settle = () => new Promise(resolve => setImmediate(resolve))
const id = index => 'af660ee5-8037-4e15-846e-' + String(index).padStart(12, '0')
const start = {
  query: 'service:api', from: '2026-03-01T10:00:00Z', to: '2026-03-01T11:00:00Z',
  retention: '24h', size: 1000, with_docs: true, histogram: { interval: '1m' }, meta: '[]',
  aggregations: [{ field: 'name', agg_func: 'count', interval: '1m' }],
}
const item = (index, status = 'done') => ({
  search_id: id(index), status, owner_name: 'alice', progress: 0.125, disk_usage: '2048',
  expires_at: '2099-01-02T00:00:00Z', request: { ...start, query: 'Query ' + index },
})
const page = Array.from({ length: 20 }, (_, i) => item(i))

function fixture(t) {
  const calls = []
  const user = ref({ name: 'alice' })
  configureSeqUi({
    auth: { user }, config: { apiUrl: '/api' },
    http: (Service, base) => {
      function send(method, path, body, { signal }) {
        const call = { ...deferred(), method, base, path, body, signal }
        calls.push(call)
        return call.promise
      }
      return new Service({
        post: (path, body, options) => send('POST', path, body, options),
        delete: (path, options) => send('DELETE', path, undefined, options),
      })
    },
  })
  const scope = effectScope()
  t.after(() => scope.stop())
  return { calls, user, scope }
}

test('delayed HTTP transport sends the full start body, fetches saved results and rejects invalid IDs', async t => {
  const { calls } = fixture(t)
  const api = getDelayedApi()
  const signal = new AbortController().signal
  const created = api.start(start, signal)
  assert.equal(calls[0].path, '/seqapi/v1/async_search/start')
  assert.equal(calls[0].signal, signal)
  assert.deepEqual(calls[0].body, start)
  calls[0].resolve({ data: { search_id: id(1) } })
  assert.equal(await created, id(1))
  const body = { search_id: id(1), limit: 20, offset: 40, order: 'asc' }
  const task = api.fetch(body, signal)
  assert.equal(calls[1].path, '/seqapi/v1/async_search/fetch')
  assert.deepEqual(calls[1].body, body)
  calls[1].resolve({ data: { ...item(1), response: { total: '27' } } })
  assert.equal((await task).response.total, '27')
  assert.equal(isDelayedId('../other'), false)
  await assert.rejects(api.delete('..'), /Invalid delayed request ID/)
  assert.equal(calls.length, 2)
  const invalid = api.start(start)
  calls[2].resolve({ data: {} })
  await assert.rejects(invalid, /Invalid delayed request ID/)
})

test('filters and display helpers handle expired tasks, malformed filters and server progress fractions', () => {
  assert.deepEqual(listFilters({ isOwn: 'true', author: ' alice ', status: 'done', search: ' Q ' }),
    { isOwn: true, author: 'alice', status: 'done', search: 'Q' })
  assert.equal(listFilters({ status: ['error', 'done'] }).status, undefined)
  assert.deepEqual(searchLoaded(page, 'query 17'), [item(17)])
  assert.deepEqual(searchLoaded(page, id(14)), [item(14)])
  assert.equal(diskSize('2048'), '2 KiB')
  assert.equal(expired('2026-01-01', Date.parse('2026-01-01')), true)
  assert.equal(progressPercent(0.125), 12.5)
  assert.equal(progressPercent(1.05), 100)
})

test('failed pages keep rows and offsets, deduplicate shifted rows and survive owner and backend changes', async t => {
  const { calls, scope, user } = fixture(t)
  const owner = ref('alice')
  const list = scope.run(() => useDelayedList(() => ({ owner_name: owner.value, status: 'done' })))
  assert.equal(calls[0].path, '/seqapi/v1/async_search/list')
  assert.deepEqual(calls[0].body, { owner_name: 'alice', status: 'done', offset: 0, limit: 20 })
  calls[0].resolve({ data: { searches: page } })
  await settle()
  const more = list.loadMore()
  list.loadMore()
  assert.equal(calls.length, 2)
  calls[1].reject(new Error('timeout'))
  await more
  assert.ok(list.error.value)
  assert.deepEqual(list.items.value, page)
  const retry = list.retry()
  assert.equal(calls[2].body.offset, 20)
  calls[2].resolve({ data: { searches: [item(19), item(20)], error: { code: 'ERROR_CODE_PARTIAL_RESPONSE', message: 'Partial' } } })
  await retry
  assert.equal(list.items.value.length, 21)
  assert.equal(list.warning.value, 'Partial')
  owner.value = 'bob'
  await nextTick()
  assert.equal(calls[3].body.offset, 0)
  assert.equal(list.items.value.length, 0)
  configureSeqUi({ config: { apiUrl: '/other' } })
  await nextTick()
  assert.ok(calls[3].signal.aborted)
  assert.equal(calls[4].base, '/other')
  calls[4].resolve({ data: { searches: [item(99)] } })
  calls[3].resolve({ data: { searches: page } })
  await settle()
  assert.deepEqual(list.items.value, [item(99)])
  user.value = null
  await nextTick()
  assert.equal(list.items.value.length, 0)
  assert.equal(calls.length, 5)
})

test('polling follows active tasks, stops on completion and invalidates pending requests after filter changes', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const { calls, scope } = fixture(t)
  const status = ref()
  scope.run(() => useDelayedList(() => ({ status: status.value })))
  calls[0].resolve({ data: { searches: [item(0, 'in_progress')] } })
  await settle()
  t.mock.timers.tick(10000)
  assert.equal(calls.length, 2)
  t.mock.timers.tick(30000)
  assert.equal(calls.length, 2)
  status.value = 'error'
  await nextTick()
  assert.equal(calls.length, 3)
  assert.equal(calls[1].signal.aborted, true)
  calls[2].resolve({ data: { searches: [item(1, 'error')] } })
  await settle()
  t.mock.timers.tick(10000)
  assert.equal(calls.length, 3)
  status.value = 'in_progress'
  await nextTick()
  scope.stop()
  assert.equal(calls[3].signal.aborted, true)
})

test('actions re-read a canceled task, reject double submits and discard results on identity changes', async t => {
  const { calls, user, scope } = fixture(t)
  let refreshed = 0
  let deleted = 0
  const props = reactive({
    id: id(8), status: 'in_progress',
    whenRefresh: () => { refreshed++ }, whenDeleted: () => { deleted++ },
  })
  const actions = scope.run(() => useDelayedActions(props))
  actions.dialog.value = 'cancel'
  props.status = 'done'
  await actions.confirm()
  assert.equal(calls.length, 0)
  props.status = 'in_progress'
  actions.dialog.value = 'cancel'
  const cancel = actions.confirm()
  await actions.confirm()
  assert.equal(calls.length, 1)
  assert.equal(calls[0].path, '/seqapi/v1/async_search/' + props.id + '/cancel')
  calls[0].resolve({ data: '' })
  await cancel
  assert.equal(refreshed, 1)
  actions.dialog.value = 'delete'
  const denied = actions.confirm()
  assert.equal(calls[1].method, 'DELETE')
  assert.equal(calls[1].path, '/seqapi/v1/async_search/' + props.id)
  calls[1].reject({ isAxiosError: true, response: { status: 401 } })
  await denied
  assert.equal(actions.error.value, 'Access denied.')
  assert.equal(deleted, 0)
  actions.dialog.value = 'delete'
  const remove = actions.confirm()
  user.value = { name: 'bob' }
  assert.ok(calls[2].signal.aborted)
  calls[2].resolve({ data: '' })
  await remove
  assert.equal(deleted, 0)
})

test('expiry updates the row without polling an expired task or a finished task', async t => {
  const now = Date.parse('2026-01-02T10:00:00Z')
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now })
  const { calls, scope } = fixture(t)
  const list = scope.run(() => useDelayedList(() => ({})))
  const task = { ...item(4, 'in_progress'), expires_at: new Date(now + 5000).toISOString() }
  calls[0].resolve({ data: { searches: [item(5), task] } })
  await settle()
  assert.equal(expired(task.expires_at, list.now.value), false)
  t.mock.timers.tick(5000)
  assert.equal(expired(task.expires_at, list.now.value), true)
  t.mock.timers.tick(30000)
  assert.equal(calls.length, 1)
})

test('anonymous sessions do not load and a denied refresh clears previously displayed data', async t => {
  const { user, calls, scope } = fixture(t)
  user.value = null
  const list = scope.run(() => useDelayedList(() => ({})))
  await list.refresh()
  assert.equal(calls.length, 0)
  user.value = { name: 'carol' }
  await nextTick()
  calls[0].resolve({ data: { searches: page } })
  await settle()
  assert.equal(list.items.value.length, 20)
  const refresh = list.refresh()
  calls[1].reject({ isAxiosError: true, response: { status: 403 } })
  await refresh
  assert.equal(list.error.value, 'Access denied.')
  assert.equal(list.items.value.length, 0)
  assert.equal(list.hasMore.value, false)
})
