import assert from 'node:assert/strict'
import { test } from 'node:test'
import { deferred } from './fixture.mjs'
import { jiti } from './setup.mjs'

const { effectScope, nextTick, ref } = await jiti.import('vue')
const { useLogCompare } = await jiti.import('#seq-ui/composables/search/use-log-compare')
const { changedSpan, compareLogFields } = await jiti.import('#seq-ui/components/log-compare/diff')
const { normalizeMessage } = await jiti.import('#seq-ui/normalizers/events')
const log = id => ({ _id: id, message: 'Event ' + id, timestamp: '2026-01-01T10:00:00Z' })
const settle = () => new Promise(resolve => setImmediate(resolve))

function fixture(t, pair) {
  const route = ref(pair)
  const calls = []
  const writes = []
  const scope = effectScope()
  t.after(() => scope.stop())
  const compare = scope.run(() => useLogCompare({
    ids: () => route.value,
    replace: ids => {
      writes.push(ids)
      route.value = ids
    },
    fetchLog(id, signal) {
      const request = { id, signal, ...deferred() }
      calls.push(request)
      return request.promise
    },
  }))
  return { compare, calls, route, writes, scope }
}

test('row selection is local, uses the loaded logs and ignores navigation echoes', async t => {
  const { compare, calls, route, writes } = fixture(t)
  const other = fixture(t)
  const first = log('A')
  compare.toggle(log(''))
  compare.toggle(first)
  assert.equal(compare.isOpen.value, false)
  assert.equal(writes.length, 0)
  compare.toggle(log('B'))
  assert.equal(compare.isOpen.value, true)
  compare.setOpen(false)
  await nextTick()
  assert.equal(compare.isOpen.value, false)
  assert.equal(compare.selected.value[0].log, first)
  compare.setOpen(true)
  compare.toggle(log('C'))
  await nextTick()
  assert.deepEqual(compare.ids.value, ['A', 'C'])
  compare.toggle(first)
  await nextTick()
  assert.deepEqual(compare.ids.value, ['C'])
  assert.equal(compare.isOpen.value, false)
  assert.equal(route.value, undefined)
  assert.deepEqual(writes, [['A', 'B'], ['A', 'C'], undefined])
  compare.toggle(log('C'))
  assert.deepEqual(compare.ids.value, [])
  assert.deepEqual(other.compare.ids.value, [])
  assert.equal(calls.length, 0)
})

test('a direct link loads both sides independently and retries just the failed side', async t => {
  const { compare, calls, writes } = fixture(t, ['A', 'B'])
  assert.deepEqual(calls.map(call => call.id), ['A', 'B'])
  assert.equal(compare.isOpen.value, true)
  calls[1].resolve(log('B'))
  await settle()
  assert.equal(compare.selected.value[0].loading, true)
  assert.equal(compare.selected.value[1].log._id, 'B')
  calls[0].resolve(null)
  await settle()
  assert.equal(compare.selected.value[0].error, 'not-found')
  compare.retry('A')
  compare.retry('A')
  compare.retry('B')
  calls[2].reject(new Error('Failed to fetch'))
  await settle()
  assert.equal(compare.selected.value[0].error, 'failed')
  compare.retry('A')
  calls[3].resolve(log('A'))
  await settle()
  assert.deepEqual(compare.selected.value.map(item => item.log._id), ['A', 'B'])
  assert.deepEqual(calls.map(call => call.id), ['A', 'B', 'A', 'A'])
  assert.deepEqual(writes, [])
})

test('navigation reuses retained IDs and aborts removed ones, including late replies for the same ID', async t => {
  const { compare, calls, route, writes } = fixture(t, ['A', 'B'])
  route.value = ['C', 'B']
  await nextTick()
  assert.equal(calls[0].signal.aborted, true)
  assert.equal(calls[1].signal.aborted, false)
  route.value = ['B', 'A']
  await nextTick()
  assert.deepEqual(calls.map(call => call.id), ['A', 'B', 'C', 'A'])
  calls[0].resolve(log('A'))
  calls[2].resolve(log('C'))
  await settle()
  assert.ok(compare.selected.value.every(item => item.loading))
  route.value = undefined
  await nextTick()
  assert.ok(calls.every(call => call.signal.aborted))
  assert.deepEqual(compare.selected.value, [])
  assert.deepEqual(writes, [])
})

test('invalid pairs do not load, reset and disposal each cancel pending requests', async t => {
  for (const pair of [['', 'B'], ['A', 'A']]) {
    const { compare, calls } = fixture(t, pair)
    assert.deepEqual(calls, [])
    assert.equal(compare.isOpen.value, false)
  }
  const { compare, calls, route, writes, scope } = fixture(t, ['A', 'B'])
  compare.reset()
  assert.deepEqual(writes, [undefined])
  assert.deepEqual(compare.ids.value, [])
  assert.ok(calls.every(call => call.signal.aborted))
  route.value = ['C', 'D']
  await nextTick()
  scope.stop()
  assert.equal(calls.length, 4)
  assert.ok(calls.every(call => call.signal.aborted))
  assert.deepEqual(writes, [undefined])
})

test('field comparison separates missing keys, scalar types, empty strings and structured JSON', () => {
  const first = { ...log('A'), status: 0, flag: false, onlyA: null, empty: '', payload: '{"a":1,"b":[2,3]}' }
  const second = { ...log('B'), status: '0', flag: false, onlyB: 1, empty: '', payload: '{"b":[2,3], "a":1}' }
  const rows = Object.fromEntries(compareLogFields(first, second).map(row => [row.key, row]))
  assert.ok(!rows._id)
  assert.equal(rows.message.status, 'Changed')
  assert.equal(rows.status.status, 'Changed')
  assert.notEqual(rows.status.left, rows.status.right)
  assert.equal(rows.flag.left, 'false')
  assert.equal(rows.flag.status, 'Same')
  assert.equal(rows.payload.status, 'Same')
  assert.equal(rows.onlyA.status, 'Only in first')
  assert.equal(rows.onlyA.left, 'null')
  assert.equal(rows.onlyB.status, 'Only in second')
  assert.equal(rows.empty.left, '""')
  assert.ok(compareLogFields(undefined, second).every(row => row.status === 'Unavailable'))
  const [big] = compareLogFields({ payload: '{"id":9007199254740992}' }, { payload: '{"id":9007199254740993}' })
  assert.equal(big.status, 'Changed')
  assert.equal(big.right, '{"id":9007199254740993}')
})

test('comparison keeps application rawTime while ignoring a host timestamp on either side', () => {
  const event = rawTime => normalizeMessage({ id: 'A', time: log('A').timestamp, data: { rawTime } })
  const host = { ...log('B'), rawTime: new Date() }
  const compare = (a, b) => compareLogFields(a, b).find(row => row.key === 'rawTime')
  assert.equal(compare(host, host), undefined)
  assert.equal(compare(event('before'), event('after')).status, 'Changed')
  assert.equal(compare(event('before'), host).status, 'Only in first')
  assert.equal(compare(host, { ...event('after') }).status, 'Only in second')
})

test('changed spans preserve inserted text and do not split emoji across fragments', () => {
  assert.deepEqual(changedSpan('ABC', 'ABXC'), { start: 2, end: 1 })
  assert.deepEqual(changedSpan('a😀b', 'a😃b'), { start: 1, end: 1 })
  assert.deepEqual(changedSpan('abc', 'xyz'), { start: 0, end: 0 })
})
