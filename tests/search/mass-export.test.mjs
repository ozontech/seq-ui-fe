import assert from 'node:assert/strict'
import { test } from 'node:test'
import { deferred } from './fixture.mjs'
import { jiti } from './setup.mjs'

const { effectScope, ref } = await jiti.import('vue')
const { configureSeqUi } = await jiti.import('#seq-ui/adapters')
const { useMassExport } = await jiti.import('#seq-ui/composables/mass-export')
const { validateExport, newExport } = await jiti.import('#seq-ui/composables/mass-export/form')
const { resultLink, exportBytes, exportDate } = await jiti.import('#seq-ui/composables/mass-export/format')

const settle = () => new Promise(resolve => setImmediate(resolve))
const job = (id, status = 'START') => ({ id, status, user_id: 'tester', progress: 0.125 })
const form = {
  ...newExport('Asia/Tokyo'), relative: false, name: 'Report', query: 'service:api',
  from: '2026-03-01T10:00', to: '2026-03-01T11:00',
}
const denied = { isAxiosError: true, response: { status: 403 } }

function fixture(t, name = 'tester', admin = true) {
  const calls = []
  const user = ref(name ? { name } : null)
  const permission = ref(admin)
  configureSeqUi({
    auth: { user, canManageMassExport: permission },
    config: { apiUrl: '/api' },
    http: (Service, base) => new Service({
      request(options) {
        const call = { ...deferred(), base, ...options }
        calls.push(call)
        return call.promise
      },
    }),
  })
  const scope = effectScope()
  t.after(() => scope.stop())
  const state = scope.run(() => useMassExport())
  return { scope, state, calls, user, permission }
}

test('dates honor the selected zone and reject invalid or skipped wall times', () => {
  assert.deepEqual(validateExport(form).body, {
    name: 'Report', query: 'service:api', from: '2026-03-01T01:00:00.000Z', to: '2026-03-01T02:00:00.000Z',
  })
  const draft = newExport('UTC', Date.parse('2026-03-01T03:04:05Z'))
  assert.equal(draft.from, '2026-03-01T02:59:05')
  assert.equal(draft.to, '2026-03-01T03:04:05')
  for (const patch of [
    { name: '  ' }, { name: 'bad/path' }, { query: '\t' }, { zone: 'Unknown/City' },
    { from: form.to }, { to: '2026-03-01T01:00' }, { from: '2026-02-31T12:34' },
    { zone: 'America/New_York', from: '2026-03-08T02:30', to: '2026-03-08T06:00' },
  ]) assert.ok(validateExport({ ...form, ...patch }).error)
})

test('relative exports calculate both boundaries at confirmation even after an earlier validation', async t => {
  const { calls, state } = fixture(t)
  calls[0].resolve({ data: { exports: [] } })
  await settle()
  const then = Date.parse('2026-03-08T06:56:04Z')
  const now = then + 600_000
  const time = t.mock.method(Date, 'now', () => then)
  state.open('America/New_York')
  const draft = state.form.value
  Object.assign(draft, { name: 'Relative', query: 'service:api' })
  assert.equal(state.validation.value.body.from, '2026-03-08T06:51:04.000Z')
  time.mock.mockImplementation(() => now)
  const pending = state.start()
  assert.deepEqual(calls[1].data, {
    name: 'Relative', query: 'service:api',
    from: '2026-03-08T07:01:04.000Z', to: '2026-03-08T07:06:04.000Z',
  })
  calls[1].reject(new Error('timeout'))
  await pending
  Object.assign(draft, { amount: '3', unit: 'hours' })
  assert.equal(validateExport(draft, now).body.from, '2026-03-08T04:06:04.000Z')
  for (const amount of ['', '-1', '0', '0.2', '1e30', '999999999999999']) {
    assert.ok(validateExport({ ...draft, amount }, now).error)
  }
  assert.deepEqual(validateExport(form, then).body, validateExport(form, now).body)
})

test('links require finished exports and HTTP(S) or a root-relative path', () => {
  const finished = job('f', 'FINISH')
  assert.equal(resultLink({ ...finished, links: '/reports/1/links' }), '/reports/1/links')
  assert.equal(resultLink({ ...finished, links: 'https://files.example/1' }), 'https://files.example/1')
  for (const links of ['javascript:alert(1)', '//files.example', 'https://user:pass@files.example', 'file:///foo', '']) {
    assert.equal(resultLink({ ...finished, links }), undefined)
  }
  assert.equal(resultLink({ ...job('r'), links: 'https://files.example/1' }), undefined)
  assert.equal(exportDate('0001-01-01T00:00:00Z', 'UTC'), '—')
  assert.equal(exportDate('2026-03-01T00:00:00Z', 'Asia/Tokyo'), '2026-03-01 09:00:00')
  assert.equal(exportBytes(2048), '2 KiB')
})

test('direct access is denied until a named user and an explicit grant are present', async t => {
  const { calls, user, state, permission } = fixture(t, '', false)
  assert.equal(state.allowed.value, false)
  state.open('UTC')
  await state.refreshAll()
  await state.check('x')
  assert.equal(calls.length, 0)
  permission.value = true
  assert.equal(calls.length, 0)
  user.value = { name: 'tester' }
  assert.equal(calls.length, 1)
  assert.equal(calls[0].method, 'GET')
  assert.equal(calls[0].url, '/massexport/v1/jobs')
  permission.value = false
  assert.ok(calls[0].signal.aborted)
  calls[0].resolve({ data: { exports: [job('x')] } })
  await settle()
  assert.deepEqual(state.jobs.value, [])
  assert.equal(state.allowed.value, false)
})

test('failed creation retains the draft, double submit sends once, a failed reload never repeats start', async t => {
  const { calls, state } = fixture(t)
  calls[0].resolve({ data: { exports: [] } })
  await settle()
  state.open('UTC')
  await state.start()
  state.close()
  assert.equal(calls.length, 1)
  state.open('UTC')
  Object.assign(state.form.value, form)
  const first = state.start()
  assert.equal(calls[1].url, '/massexport/v1/start')
  assert.deepEqual(calls[1].data, validateExport(form).body)
  assert.equal(calls[1].method, 'POST')
  await state.start()
  state.close()
  assert.equal(calls.length, 2)
  calls[1].reject(new Error('timeout'))
  await first
  assert.deepEqual(state.form.value, form)
  assert.ok(state.formError.value)
  const second = state.start()
  calls[2].resolve({ data: { session_id: 'job#1' } })
  await settle()
  assert.equal(calls[3].url, '/massexport/v1/jobs')
  calls[3].reject(new Error('unavailable'))
  await second
  assert.ok(state.error.value)
  assert.equal(state.form.value, undefined)
  assert.equal(state.created.value, 'job#1')
  assert.equal(calls.length, 4)
})

test('row commands verify status before writing and reconcile the current state even after a conflict', async t => {
  const { calls, state } = fixture(t)
  calls[0].resolve({ data: { exports: [job('a'), job('b'), job('c', 'FAIL'), job('d', 'FUTURE')] } })
  await settle()
  assert.equal(state.jobs.value[3].status, 'UNSPECIFIED')
  await state.restore('c')
  state.requestCancel('d')
  assert.equal(state.cancelId.value, undefined)
  state.requestCancel('a')
  assert.equal(calls.length, 1)
  const cancel = state.confirmCancel()
  assert.equal(calls[1].url, '/massexport/v1/check')
  assert.deepEqual(calls[1].data, { session_id: 'a' })
  await state.check('a')
  await state.restore('b')
  await state.refreshAll()
  assert.equal(calls.length, 2)
  assert.equal(state.pending.size, 1)
  calls[1].resolve({ data: job('a', 'FINISH') })
  await cancel
  assert.equal(state.jobs.value[0].status, 'FINISH')
  assert.ok(state.rowErrors.get('a'))
  const restore = state.restore('b')
  assert.equal(state.pending.size, 1)
  calls[2].resolve({ data: job('b') })
  await settle()
  assert.equal(calls[3].url, '/massexport/v1/restore')
  assert.deepEqual(calls[3].data, { session_id: 'b' })
  calls[3].reject({ isAxiosError: true, response: { status: 409 } })
  await settle()
  assert.equal(calls[4].url, '/massexport/v1/check')
  calls[4].resolve({ data: job('b', 'CANCEL') })
  await restore
  assert.equal(state.jobs.value[1].status, 'CANCEL')
  assert.ok(state.rowErrors.get('b'))
  assert.equal(state.busy.value, false)
})

test('approved cancellation runs check, cancel and check, with no optimistic status change', async t => {
  const { calls, state } = fixture(t)
  calls[0].resolve({ data: { exports: [job('a')] } })
  await settle()
  state.requestCancel('a')
  const cancel = state.confirmCancel()
  await state.confirmCancel()
  calls[1].resolve({ data: job('a') })
  await settle()
  calls[2].resolve({ data: '' })
  await settle()
  assert.equal(state.jobs.value[0].status, 'START')
  calls[3].resolve({ data: job('a', 'CANCEL') })
  await cancel
  assert.equal(state.jobs.value[0].status, 'CANCEL')
  assert.deepEqual(calls.slice(1).map(call => call.url), [
    '/massexport/v1/check', '/massexport/v1/cancel', '/massexport/v1/check',
  ])
  for (const call of calls.slice(1)) assert.deepEqual(call.data, { session_id: 'a' })
})

test('session change, backend change and server denial clear data and cancel pending work', async t => {
  const { calls, state, user } = fixture(t)
  calls[0].resolve({ data: { exports: [job('a')] } })
  await settle()
  state.requestCancel('a')
  const pending = state.confirmCancel()
  user.value = { name: 'other' }
  assert.ok(calls[1].signal.aborted)
  assert.equal(state.jobs.value.length, 0)
  calls[1].resolve({ data: job('a') })
  await pending
  assert.equal(calls.length, 3)
  configureSeqUi({ config: { apiUrl: '/new' } })
  assert.ok(calls[2].signal.aborted)
  assert.equal(calls[3].base, '/new')
  calls[3].resolve({ data: { exports: [job('b')] } })
  await settle()
  const check = state.check('b')
  calls[4].reject(denied)
  await check
  assert.deepEqual(state.jobs.value, [])
  assert.equal(state.allowed.value, false)
  assert.equal(state.busy.value, false)
  await state.refreshAll()
  assert.equal(calls.length, 5)
})

test('invalid checks, a stale confirmation and disposal cannot modify a different export', async t => {
  const { calls, state, scope } = fixture(t)
  calls[0].resolve({ data: { exports: [job('a')] } })
  await settle()
  state.requestCancel('a')
  const cancel = state.confirmCancel()
  calls[1].resolve({ data: job('other') })
  await cancel
  assert.ok(state.rowErrors.get('a'))
  assert.deepEqual(state.jobs.value, [job('a')])
  assert.equal(calls.length, 2)
  state.requestCancel('a')
  const action = state.confirmCancel()
  scope.stop()
  assert.equal(calls[2].signal.aborted, true)
  calls[2].resolve({ data: job('a') })
  await action
  await state.refreshAll()
  assert.equal(calls.length, 3)
  assert.deepEqual(state.jobs.value, [])
})

test('the start endpoint may report a revoked grant as HTTP 500 and must discard the draft', async t => {
  const { calls, state } = fixture(t)
  calls[0].resolve({ data: { exports: [job('a', 'FINISH')] } })
  await settle()
  state.open('UTC')
  Object.assign(state.form.value, form)
  const pending = state.start()
  calls[1].reject({ isAxiosError: true, response: { status: 500, data: { message: 'permission denied' } } })
  await pending
  assert.equal(state.allowed.value, false)
  assert.equal(state.form.value, undefined)
  assert.deepEqual(state.jobs.value, [])
})
