import assert from 'node:assert/strict'
import { test } from 'node:test'
import { deferred } from './fixture.mjs'
import { jiti, setup } from './setup.mjs'

const { shallowRef } = await jiti.import('vue')
const { useLogResults } = await jiti.import('#seq-ui/composables/search/use-log-results')
const { useHistogram } = await jiti.import('#seq-ui/composables/use-histogram')
const { parsePage, firstView, pagePosition, resolvePageSize, totalPages, scrollBatch } =
  await jiti.import('#seq-ui/helpers/log-pagination')

test('page inputs, limits, count and offsets have distinct invalid, unknown and zero states', () => {
  for (const raw of [0, -1, 0.1, null, '', '2.0', '2x', '2e3', ' 2', '+2', ['2'], '9007199254740992']) {
    assert.equal(parsePage(raw), undefined)
  }
  assert.equal(parsePage('13'), 13)
  assert.equal(resolvePageSize(37), 37)
  assert.equal(resolvePageSize(101), 100)
  assert.equal(resolvePageSize(0), 100)
  assert.equal(totalPages(undefined, 37), null)
  assert.equal(totalPages(74, 0), null)
  assert.equal(totalPages(0, 37), 0)
  assert.equal(totalPages(74, 37), 2)
  assert.equal(totalPages(75, 37), 3)
  assert.deepEqual(firstView('pages'), { mode: 'pages', page: 1 })
  assert.deepEqual(firstView('scroll'), { mode: 'scroll' })
  assert.deepEqual(pagePosition(3, 37, null), { offset: 74, withTotal: true })
  assert.deepEqual(pagePosition(3, 37, 3), { offset: 74, withTotal: false })
  assert.equal(pagePosition(3, 37, 2), undefined)
  assert.equal(pagePosition(0, 37, null), undefined)
  assert.equal(pagePosition(2, 0, null), undefined)
  assert.equal(pagePosition(2 ** 31, 1, null).offset, 2147483647)
  assert.equal(pagePosition(2 ** 31 + 1, 1, null), undefined)
})

test('incomplete batches never advance a cursor or duplicate committed IDs', () => {
  const ids = new Set(['a', 'b'])
  for (const batch of [['a', 'b'], ['c', 'a'], ['c', 'c'], ['x', ' '], ['c', 'd', 'e']]) {
    const { rows, position } = scrollBatch(batch.map(_id => ({ _id })), 2, ids, 'b')
    assert.equal(position.kind, 'paused')
    assert.equal(position.offsetId, 'b')
    assert.ok(position.warning)
    assert.equal(new Set([...ids, ...rows.map(r => r._id)]).size, ids.size + rows.length)
  }
  assert.equal(scrollBatch([], 2, ids, 'b', 'Partial').position.kind, 'paused')
  assert.equal(scrollBatch([], 2, ids, 'b').position.kind, 'end')
  assert.deepEqual([...ids], ['a', 'b'])
})

function createResults(count, size, ignoreAbort = false) {
  const fixture = setup(count, { maxSearchLimit: size, ignoreAbort })
  const run = { requestQuery: 'Row', from: '2026-01-01T00:00:00Z', to: '2026-01-01T00:01:00Z' }
  const active = shallowRef({ run, client: fixture.api, pageSize: Promise.resolve(size) })
  const histogram = useHistogram(active)
  const { results, reload } = useLogResults(active, histogram)
  return { ...fixture, results, reload, histogram, ids: () => results.data.value.map(row => row._id) }
}

for (const order of ['asc', 'desc']) {
  test(order + ': the executor uses the last visible ID, no extra row and no requests after the end', async () => {
    for (const limit of [1, 37, 100]) {
      for (const count of new Set([0, 1, limit - 1, limit, limit + 1, 2 * limit, 2 * limit + 1])) {
        const { events, calls, ids, reload, results, histogram } = createResults(count, limit)
        const expected = events.map(e => e.id)
        if (order === 'desc') expected.reverse()
        results.timeDirection.value = order
        histogram.visible.value = true
        await reload()
        assert.ok(calls[0].body.histogram)
        for (let start = limit; start <= count; start += limit) {
          assert.equal(results.hasMore.value, true)
          await Promise.all([results.loadMore(), results.loadMore()])
          assert.equal(calls.at(-1).body.offset_id, expected[start - 1])
          assert.equal(calls.at(-1).body.histogram, undefined)
        }
        assert.equal(results.hasMore.value, false)
        await results.loadMore()
        await results.retry()
        assert.equal(calls.length, 1 + Math.floor(count / limit))
        assert.deepEqual(ids(), expected)
        assert.equal(results.phase.value, count ? 'ready' : 'empty')
        assert.equal(results.total.value, undefined)
        assert.equal(calls[0].body.offset_id, undefined)
        for (const { body } of calls) {
          assert.equal(body.limit, limit)
          assert.equal(body.order, order)
          assert.ok(!('offset' in body || 'withTotal' in body))
        }
      }
    }
  })
}

test('a missing initial cursor, a failed retry and a partial continuation keep the last confirmed position', async () => {
  const { events, replies, calls, ids, results, reload } = createResults(4, 2)
  replies.push(data => {
    delete data.events.at(-1).id
    return data
  })
  await reload()
  assert.match(results.warning.value, /no ID/)
  assert.deepEqual(ids(), [events[3].id, ''])
  await results.loadMore()
  assert.equal(calls.length, 1)
  await results.retry()
  assert.deepEqual(calls[0].body, calls[1].body)
  assert.equal(results.warning.value, undefined)
  const confirmed = ids()
  replies.push(
    data => ({ events: data.events.slice(1), partialResponse: true }),
    () => { throw new Error('Offline') },
  )
  await results.loadMore()
  assert.deepEqual(ids(), [...confirmed, events[0].id])
  assert.equal(results.hasMore.value, false)
  await results.retry()
  assert.ok(results.loadMoreError.value)
  assert.deepEqual(ids(), [...confirmed, events[0].id])
  await results.loadMore()
  assert.equal(calls.length, 4)
  await results.retry()
  assert.equal(results.warning.value, undefined)
  assert.equal(results.loadMoreError.value, undefined)
  assert.deepEqual(ids(), events.map(e => e.id).reverse())
  for (const { body } of calls.slice(2)) assert.equal(body.offset_id, confirmed.at(-1))
})

test('late success and failure after sorting cannot advance the new cursor or clear its spinner', async () => {
  for (const fail of [false, true]) {
    const { events, replies, calls, results, reload, ids } = createResults(4, 2, true)
    await reload()
    const old = deferred()
    const current = deferred()
    const sorted = deferred()
    replies.push(async data => { await old.promise; return data }, async data => {
      sorted.resolve()
      await current.promise
      return data
    })
    const append = results.loadMore()
    await Promise.resolve()
    results.setTimeDirection('asc')
    await sorted.promise
    if (fail) old.reject(new Error('late failure'))
    else old.resolve()
    await append
    assert.ok(calls[1].signal.aborted)
    assert.equal(calls[2].body.offset_id, undefined)
    assert.equal(results.isLoading.value, true)
    assert.deepEqual(ids(), [])
    assert.equal(results.loadMoreError.value, undefined)
    current.resolve()
    await new Promise(resolve => setImmediate(resolve))
    await results.loadMore()
    assert.equal(calls[3].body.offset_id, events[1].id)
    assert.deepEqual(ids(), events.map(e => e.id))
  }
})

test('retry includes a partial initial histogram but never requests one for cursor continuations', async () => {
  const { calls, replies, results, reload, histogram } = createResults(3, 2)
  histogram.visible.value = true
  replies.push(data => ({ ...data, partialResponse: true }))
  await reload()
  assert.ok(calls[0].body.histogram)
  assert.ok(results.warning.value)
  await results.retry()
  assert.deepEqual(calls[1].body, calls[0].body)
  assert.equal(results.warning.value, undefined)
  await results.loadMore()
  assert.equal(calls[2].body.histogram, undefined)
})
