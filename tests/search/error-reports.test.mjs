import assert from 'node:assert/strict'
import { test } from 'node:test'
import { deferred } from './fixture.mjs'
import { jiti } from './setup.mjs'

const { computed, effectScope, nextTick, ref } = await jiti.import('vue')
const { configureSeqUi } = await jiti.import('#seq-ui/adapters')
const { getTopGroups, getReleaseDiff } = await jiti.import('#seq-ui/api/services/error-groups-reports')
const { useGroupReport } = await jiti.import('#seq-ui/composables/error-groups/report')
const { releaseRequest, onlyOneRelease } = await jiti.import('#seq-ui/composables/error-groups/diff')
const settle = () => new Promise(resolve => setImmediate(resolve))

function fixture(t) {
  const calls = []
  configureSeqUi({
    http: Service => new Service({
      post(path, body, { signal }) {
        const request = { ...deferred(), path, body, signal }
        calls.push(request)
        return request.promise
      },
    }),
  })
  const scope = effectScope()
  t.after(() => scope.stop())
  return { calls, scope }
}

test('top groups preserve uint64 IDs, retry the same offset and ignore stale responses', async t => {
  const { calls, scope } = fixture(t)
  const params = ref({ env: 'test', source: 'app', time_range: { duration: '1h' } })
  const report = scope.run(() => useGroupReport(() => params.value, getTopGroups, 1))
  const first = { hash: '18446744073709551615', message: 'Test', source: 'app', seen_total: 12 }
  assert.equal(calls[0].path, '/errorgroups/v1/top_groups')
  assert.deepEqual(calls[0].body, { ...params.value, offset: 0, limit: 1, with_total: true })
  calls[0].resolve({ data: { groups: [first] } })
  await settle()
  assert.equal(report.total.value, undefined)
  assert.equal(report.hasMore.value, true)
  const append = report.loadMore()
  await report.loadMore()
  assert.equal(calls.length, 2)
  calls[1].reject(new Error('timeout'))
  await append
  assert.ok(report.error.value)
  assert.deepEqual(report.groups.value, [first])
  const retry = report.retry()
  assert.equal(calls[2].body.offset, 1)
  assert.deepEqual(calls[2].body, calls[1].body)
  params.value = { env: 'other' }
  await nextTick()
  assert.ok(calls[2].signal.aborted)
  assert.equal(calls[3].body.offset, 0)
  calls[3].resolve({ data: { groups: [], total: 0 } })
  calls[2].resolve({ data: { groups: [first], total: 2 } })
  await retry
  assert.deepEqual(report.groups.value, [])
  assert.equal(report.total.value, 0)
  assert.equal(report.hasMore.value, false)
  assert.equal(report.error.value, undefined)
})

test('release comparison requires a pair, reuses rows on swap and filters only confirmed one-sided counts', async t => {
  const { calls, scope } = fixture(t)
  const filters = ref({ service: 'web', env: 'test', source: 'app', release1: 'v1', release2: 'v1' })
  const order = ref('frequent')
  const params = computed(previous => releaseRequest(filters.value, order.value, previous))
  const report = scope.run(() => useGroupReport(() => params.value, getReleaseDiff))
  assert.equal(calls.length, 0)
  filters.value.release2 = 'v2'
  await nextTick()
  assert.equal(calls[0].path, '/errorgroups/v1/diff_by_releases')
  assert.deepEqual(calls[0].body, {
    service: 'web', env: 'test', source: 'app', releases: ['v1', 'v2'],
    order: 'frequent', offset: 0, limit: 20, with_total: true,
  })
  const row = { hash: '1', release_infos: { v1: { seen_total: 3 }, v2: { seen_total: 0 } } }
  calls[0].resolve({ data: { groups: [row], total: 1 } })
  await settle()
  assert.ok(onlyOneRelease(row, 'v1', 'v2'))
  assert.equal(onlyOneRelease(row, 'v1', 'missing'), false)
  filters.value = { ...filters.value, release1: 'v2', release2: 'v1' }
  await nextTick()
  assert.equal(calls.length, 1)
  assert.deepEqual(report.groups.value, [row])
  order.value = 'latest'
  await nextTick()
  assert.equal(calls[1].body.order, 'latest')
  assert.deepEqual(report.groups.value, [])
  scope.stop()
  assert.ok(calls[1].signal.aborted)
})

test('unique groups follow unfiltered offsets until twenty visible rows, then cancel on pair change', async t => {
  const { useReleaseReport } = await jiti.import('#seq-ui/composables/error-groups/diff')
  const { calls, scope } = fixture(t)
  const params = ref({ service: 'web', releases: ['v1', 'v2'], order: 'frequent' })
  const unique = ref(false)
  const { report, visible } = scope.run(() => useReleaseReport(() => params.value, () => unique.value))
  const rows = (offset, uniqueCount) => Array.from({ length: 20 }, (_, i) => ({
    hash: String(offset + i + 1),
    release_infos: { v1: { seen_total: 3 }, v2: { seen_total: i < uniqueCount ? 0 : 7 } },
  }))
  calls[0].resolve({ data: { groups: rows(0, 0), total: 100 } })
  await settle()
  assert.equal(calls.length, 1)
  unique.value = true
  await settle()
  assert.equal(calls[1].body.offset, 20)
  calls[1].resolve({ data: { groups: rows(20, 19), total: 100 } })
  await settle()
  assert.equal(calls[2].body.offset, 40)
  calls[2].reject(new Error('timeout'))
  await settle()
  assert.equal(calls.length, 3)
  assert.ok(report.error.value)
  const retry = report.retry()
  assert.equal(calls[3].body.offset, 40)
  calls[3].resolve({ data: { groups: rows(40, 1), total: 100 } })
  await retry
  await settle()
  assert.equal(visible.value.length, 20)
  assert.equal(calls.length, 4)
  params.value.releases = ['v1', 'v3']
  await settle()
  calls[4].resolve({ data: { groups: rows(0, 0), total: 30 } })
  await settle()
  assert.equal(calls[5].body.offset, 20)
  params.value.releases = ['v1', 'v4']
  await settle()
  assert.equal(calls[5].signal.aborted, true)
  calls[5].resolve({ data: { groups: rows(20, 10), total: 30 } })
  calls[6].resolve({ data: { groups: [], total: 0 } })
  await settle()
  assert.equal(report.groups.value.length, 0)
  assert.equal(calls.length, 7)
})
