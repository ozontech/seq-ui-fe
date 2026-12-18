import assert from 'node:assert/strict'
import { test } from 'node:test'
import { jiti } from './setup.mjs'

const { createRouter, createMemoryHistory } = await jiti.import('vue-router')
const { delayedLocation } = await jiti.import('#seq-ui/composables/delayed/common')
const { delayedCounts } = await jiti.import('#seq-ui/composables/delayed/result')
const { SEQ_UI_ROUTES } = await jiti.import('#seq-ui/routes')

const id = '00000000-0000-4000-8000-000000000001'
test('sharing a task keeps the router base, optional source and environment but never the list or session state', async () => {
  const router = createRouter({
    history: createMemoryHistory('/console/'),
    routes: [
      { name: SEQ_UI_ROUTES.delayedRequests, path: '/seq/:datasource?/delayed-requests', component: {} },
      { name: SEQ_UI_ROUTES.delayedRequest, path: '/seq/:datasource?/delayed-requests/:id', component: {} },
    ],
  })
  await router.push('/seq/main/delayed-requests?author=someone&status=done&search=abc&env=qa%2B2#filters')
  const list = router.currentRoute.value
  const target = delayedLocation(id, list)
  const href = router.resolve(target).href
  assert.equal(href, '/console/seq/main/delayed-requests/' + id + '?env=qa%2B2')
  await router.push({ ...target, query: { ...target.query, returnTo: list.fullPath, signedIn: '1' } })
  assert.equal(router.resolve(delayedLocation(id, router.currentRoute.value)).href, href)
  assert.equal(router.currentRoute.value.query.returnTo, list.fullPath)
  await router.push('/seq/delayed-requests?search=abc')
  assert.equal(router.resolve(delayedLocation(id, router.currentRoute.value)).href, '/console/seq/delayed-requests/' + id)
})

test('matching events, saved cap and loaded rows are independent and preserve int64 totals', () => {
  const task = { request: { size: 100, with_docs: true }, response: { total: '1000' } }
  assert.deepEqual(delayedCounts(task, 40), {
    matching: '1000', limit: 100, loaded: 40, capped: true, available: 100,
  })
  task.response.total = '9007199254740993'
  assert.equal(delayedCounts(task, 100).matching, '9007199254740993')
  assert.equal(delayedCounts(task, 100).available, 100)
  task.response.total = '20'
  assert.deepEqual(delayedCounts(task, 20), {
    matching: '20', limit: 100, loaded: 20, capped: false, available: 20,
  })
  task.request.with_docs = false
  assert.equal(delayedCounts(task, 0).limit, undefined)
})

test('unknown or inconsistent totals never imply zero matches or that the limit was reached', () => {
  const request = { size: 100, with_docs: true }
  for (const total of [null, undefined, '', 'unknown', '-1', '1.2', '0', 0, '10']) {
    assert.deepEqual(delayedCounts({ request, response: { total } }, 40), {
      matching: undefined, limit: 100, loaded: 40, capped: false, available: undefined,
    })
  }
  for (const total of [0, '0']) {
    assert.equal(delayedCounts({ request, response: { total } }, 0).matching, '0')
  }
})

test('refresh can supply a missing total without replacing widgets and a new task starts with fresh counts', async t => {
  const { configureSeqUi } = await jiti.import('#seq-ui/adapters')
  const { useDelayedResult } = await jiti.import('#seq-ui/composables/delayed/result')
  const { effectScope, ref } = await jiti.import('vue')
  const current = ref(id)
  const totals = [undefined, '50', undefined, undefined]
  const scope = effectScope()
  t.after(() => scope.stop())
  configureSeqUi({
    auth: { user: ref({ name: 'tester' }) },
    http: Service => new Service({
      post: async () => ({ data: {
        request: { size: 20, with_docs: true }, status: 'done', expires_at: '2099-01-01T00:00:00Z',
        response: { total: totals.shift(), events: [{ id, time: '2026-01-01T00:00:00Z', data: { message: 'line' } }] },
      } }),
    }),
  })
  const result = scope.run(() => useDelayedResult(() => current.value))
  await new Promise(resolve => setImmediate(resolve))
  const initial = result.task.value
  assert.equal(result.counts.value.matching, undefined)
  await result.refresh()
  assert.equal(result.counts.value.matching, '50')
  assert.equal(result.counts.value.capped, true)
  await result.refresh()
  assert.equal(result.counts.value.matching, '50')
  assert.equal(result.task.value, initial)
  current.value = id.slice(0, -1) + '2'
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(result.counts.value.matching, undefined)
  assert.equal(result.counts.value.loaded, 1)
})
