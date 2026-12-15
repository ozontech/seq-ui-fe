import assert from 'node:assert/strict'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { createJiti } from 'jiti'
import { deferred, searchFixture } from './fixture.mjs'

const src = fileURLToPath(new URL('../../packages/seq-ui/src', import.meta.url))
const jiti = createJiti(import.meta.url, { alias: { '#seq-ui': src } })
const { createPinia, setActivePinia } = await jiti.import('pinia')
const { SeqUiServerService } = await jiti.import('#seq-ui/api/services/seq-ui-server')
const { loadLimits, searchPageSize } = await jiti.import('#seq-ui/api/search-limits')
setActivePinia(createPinia())

function setup(count, options) {
  const fixture = searchFixture(count, options)
  return { ...fixture, api: new SeqUiServerService(fixture.http) }
}

const window = { query: 'Row', from: '2026-01-01T00:00:00Z', to: '2026-01-01T00:01:00Z' }

for (const order of ['asc', 'desc']) {
  test(order + ': cursor and pages yield the same ordered IDs including timestamp ties', async () => {
    for (const limit of [1, 37, 100]) {
      for (const count of new Set([0, 1, limit - 1, limit, limit + 1, 2 * limit - 1, 2 * limit, 2 * limit + 1])) {
        const { api, calls, events } = setup(count, { maxSearchLimit: limit })
        const expected = events.map(event => event.id)
        if (order === 'desc') expected.reverse()
        const common = { ...window, limit, order }
        const scrolled = []
        for (let i = 0; i <= count; i += limit) {
          const offsetId = scrolled.at(-1)
          const result = await api.fetchMessages({ ...common, offsetId })
          assert.deepEqual(calls.at(-1).body, i ? { ...common, offset_id: expected[i - 1] } : common)
          assert.equal(result.total, undefined)
          scrolled.push(...result.events.map(row => row._id))
        }
        assert.equal(calls.length, Math.floor(count / limit) + 1)
        assert.deepEqual(scrolled, expected)

        const paged = []
        for (let offset = 0; offset < Math.max(count, 1); offset += limit) {
          const body = { ...common, offset, withTotal: offset === 0 }
          const result = await api.fetchMessages(body)
          assert.deepEqual(calls.at(-1).body, body)
          assert.equal(result.total, offset ? undefined : count)
          paged.push(...result.events.map(row => row._id))
        }
        assert.deepEqual(paged, expected)
      }
    }
  })
}

test('direct third page uses the server size, includes the histogram and forwards both signals', async () => {
  const { api, calls } = setup(80, { maxSearchLimit: 37, maxOffset: 74 })
  const { signal } = new AbortController()
  const limits = await api.getLimits(signal)
  assert.deepEqual(limits, { maxSearchLimit: 37, maxExportLimit: 12000 })
  const body = { ...window, offset: 74, limit: limits.maxSearchLimit, withTotal: true }
  const page = await api.fetchMessages({ ...body, interval: '1s' }, signal)
  assert.equal(page.total, 80)
  assert.equal(page.events.length, 6)
  assert.deepEqual(calls.map(c => [c.method, c.path, c.body]), [
    ['get', '/seqapi/v1/limits', undefined],
    ['post', '/seqapi/v1/search', { ...body, histogram: { interval: '1s' } }],
  ])
  for (const call of calls) assert.equal(call.signal, signal)
  await assert.rejects(api.fetchMessages({ ...body, offset: 111 }), /Server limit/)
})

test('invalid positions and int32 overflows fail before HTTP', async () => {
  const { api, calls } = setup(1)
  for (const args of [
    { offset: 0, offsetId: 'id' }, { offsetId: ' ' }, { offsetId: 12 }, { withTotal: true },
    { offsetId: 'id', withTotal: true }, { offset: 0, withTotal: 'false' }, { limit: 0 },
    ...[-1, 0.1, NaN, 2 ** 31].flatMap(n => [{ offset: n }, { limit: n }]),
  ]) await assert.rejects(api.fetchMessages(args))
  assert.equal(calls.length, 0)
})

test('unknown, contradictory and partial totals retain rows and diagnostics', async () => {
  const { api, replies } = setup(1)
  const request = { offset: 0, withTotal: true }
  for (const total of [undefined, null, '', '  ', '1.0', '1e0', -1, '0', '2', '9007199254740992', true]) {
    replies.push(data => ({ ...data, total }))
    const result = await api.fetchMessages(request)
    assert.equal(result.total, undefined)
    assert.equal(result.events.length, 1)
  }
  for (const diagnostic of [
    { partialResponse: true }, { error: { code: 'ERROR_CODE_PARTIAL_RESPONSE' } },
    { error: { code: 'ERROR_CODE_QUERY_TOO_HEAVY', message: 'Too many events' } },
  ]) {
    replies.push(data => ({ ...data, ...diagnostic }))
    const result = await api.fetchMessages(request)
    assert.equal(result.total, undefined)
    assert.equal(result.events.length, 1)
    assert.deepEqual(result.error, diagnostic.error)
    assert.equal(result.partialResponse, diagnostic.partialResponse)
  }
  assert.equal((await api.fetchMessages({ offset: 100, withTotal: true })).total, 1)
  assert.equal((await setup(0).api.fetchMessages(request)).total, 0)
})

test('an aborted request rejects, but hosts can also deliver a stale boundary after a newer response', async () => {
  for (const ignoreAbort of [false, true]) {
    const { api, replies, events } = setup(2, { ignoreAbort })
    const gate = deferred()
    replies.push(async data => {
      await gate.promise
      delete data.events[0].id
      return data
    })
    const abort = new AbortController()
    const old = api.fetchMessages({ limit: 1 }, abort.signal)
    abort.abort()
    const fresh = await api.fetchMessages({ offsetId: events[1].id, limit: 1 })
    assert.equal(fresh.events[0]._id, events[0].id)
    gate.resolve()
    if (ignoreAbort) assert.equal((await old).events[0]._id, '')
    else await assert.rejects(old, { code: 'ERR_CANCELED' })
  }
})

test('limits share one in-flight request per source, recover after failure and isolate late replies', async () => {
  const { api, calls, replies } = setup(0, { maxSearchLimit: 37 })
  const gate = deferred()
  replies.push(() => gate.promise)
  const old = searchPageSize(api, 'a')
  const metadata = loadLimits(api, 'a')
  assert.equal(calls.length, 1)
  assert.equal(await searchPageSize(api, 'b'), 37)
  gate.resolve({ maxSearchLimit: 12 })
  assert.equal(await old, 12)
  assert.equal((await metadata).maxSearchLimit, 12)
  assert.equal(await searchPageSize(api, 'b'), 37)
  assert.equal(calls.length, 2)
  replies.push(() => { throw new Error('Offline') })
  assert.equal(await searchPageSize(api, 'c'), 100)
  assert.equal(await searchPageSize(api, 'c'), 37)
  assert.equal(await searchPageSize({}), 100)
  assert.equal(await searchPageSize({ getLimits: async () => null }), 100)
  for (const maxSearchLimit of [undefined, 0, -1, 1.5, '12', 500]) {
    assert.equal(await searchPageSize({ getLimits: async () => ({ maxSearchLimit }) }), 100)
  }
})

test('the adapter preserves a repeated boundary and sends the same cursor on explicit retry', async () => {
  const { api, calls, replies, events } = setup(2)
  const request = { offsetId: events[1].id, limit: 1, order: 'desc' }
  replies.push(
    (data, body) => {
      data.events[0].id = body.offset_id
      return data
    },
    () => { throw new Error('Connection lost') },
  )
  const repeated = await api.fetchMessages(request)
  assert.equal(repeated.events[0]._id, request.offsetId)
  await assert.rejects(api.fetchMessages(request), /Connection lost/)
  assert.equal(calls.length, 2)
  const retried = await api.fetchMessages(request)
  assert.equal(retried.events[0]._id, events[0].id)
  assert.deepEqual(calls[2].body, calls[1].body)
})

test('the lookup deadline releases rows even if the limits provider ignores abort', async () => {
  const pending = deferred()
  let signal
  const client = {
    getLimits(s) {
      signal = s
      return pending.promise
    },
  }
  assert.equal(await searchPageSize(client), 100)
  assert.equal(signal.aborted, true)
  client.getLimits = async () => ({ maxSearchLimit: 37 })
  pending.resolve({ maxSearchLimit: 9 })
  assert.equal(await searchPageSize(client), 37)
})
