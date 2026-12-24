import { test } from 'node:test'
import assert from 'node:assert/strict'
import { deferred } from './fixture.mjs'
import { jiti } from './setup.mjs'

const { ref, effectScope, nextTick } = await jiti.import('vue')
const { configureSeqUi, useSeqUi } = await jiti.import('#seq-ui/adapters')
const { groupFilters, groupBody, groupLogs, groupId, useGroupFilters } = await jiti.import('#seq-ui/composables/error-groups/filters')
const { parsePeriod, periodRequest, periodQuery } = await jiti.import('#seq-ui/composables/error-groups/period')
const { useGroupRequest } = await jiti.import('#seq-ui/composables/error-groups/request')

test('error group links retain uint64 IDs, scope and only scalar custom fields', () => {
  assert.equal(groupId('18446744073709551615'), '18446744073709551615')
  for (const id of ['18446744073709551616', ['42'], '-1', '0', '1.0', '12x', 55]) assert.equal(groupId(id), undefined)
  const filters = groupFilters({
    service: ' api ', env: 'prod', source: 'worker', release: 'r1', new: 'true', 'filter.zone': 'west',
    'filter.': 'invalid', 'filter.unknown': ['x', 'y'], 'filter.empty': '', returnTo: '/error-groups',
  })
  assert.deepEqual(groupBody(filters), {
    service: 'api', env: 'prod', source: 'worker', release: 'r1', filter: { custom: { zone: 'west' } },
  })
})

test('absolute period round trips in UTC, all time omits time_range and invalid ranges fall back', () => {
  const period = parsePeriod({ from: '2026-03-01T10:00:00+03:00', to: '2026-03-02T10:00:00+03:00', duration: '1h' })
  assert.deepEqual(period, { from: '2026-03-01T07:00:00.000Z', to: '2026-03-02T07:00:00.000Z' })
  assert.deepEqual(parsePeriod(periodQuery(period)), period)
  assert.deepEqual(parsePeriod({ from: period.to, to: period.from, duration: '1h' }), { duration: '1h' })
  assert.deepEqual(parsePeriod({ from: '900', to: '1800', duration: '-5h' }), { duration: '24h' })
  assert.equal(periodRequest(parsePeriod({ duration: 'all' })), undefined)
  assert.deepEqual(periodQuery({ duration: '1h' }), { duration: '1h', from: undefined, to: undefined })
})

test('group logs use the hour ending at last seen and do not widen malformed queries', () => {
  const last = '2026-01-02T00:02:00Z'
  const logs = groupLogs({ service: 'a"b', path: 'a\\b' }, last, 'prod')
  assert.deepEqual(logs.query, {
    q: 'service:"a\\"b" AND path:"a\\\\b"', env: 'prod',
    from: '2026-01-01T23:02:00.000Z', to: '2026-01-02T00:02:00.000Z',
  })
  assert.equal(groupLogs({ message: 'foo*\n\tbar' }, last, '').query.q, 'message:"foo\\*\\n\\tbar"')
  assert.equal(groupLogs({}, last, ''), undefined)
  assert.equal(groupLogs({ service: 'a', 'OR other': 'b' }, last, ''), undefined)
  assert.equal(groupLogs({ service: 'a' }, 'bad', ''), undefined)
})

test('a direct group link preserves the optional datasource when opening logs or returning to groups', async () => {
  const { createApp } = await jiti.import('vue')
  const { createRouter, createMemoryHistory } = await jiti.import('vue-router')
  const { createSeqUiRoutes } = await jiti.import('#seq-ui/routes')
  const { logSource } = await jiti.import('#seq-ui/helpers/log-source')
  const router = createRouter({
    history: createMemoryHistory('/console/'),
    routes: createSeqUiRoutes('/seq/:datasource?').map(route => ({ ...route, component: {} })),
  })
  const app = createApp({}).use(router)
  await router.push('/seq/main/error-groups/42?env=qa%2B2&service=api')
  const { filters, backLink } = app.runWithContext(useGroupFilters)
  assert.equal(router.resolve(backLink().to).href, '/console/seq/main/error-groups?env=qa%2B2&service=api')
  const logs = groupLogs({ service: 'api' }, '2026-01-02T00:02:00Z', filters.value.env, logSource(router.currentRoute.value).params)
  const target = router.resolve(logs)
  assert.equal(target.path, '/seq/main')
  assert.equal(target.query.env, 'qa+2')
  assert.equal(target.query.service, undefined)
})

test('group requests drop stale results, retry errors and invalidate on session and backend changes', async () => {
  const previous = useSeqUi()
  const scope = effectScope()
  try {
    const user = ref(null)
    configureSeqUi({ auth: { user } })
    const group = ref('1')
    const requests = []
    const result = scope.run(() => useGroupRequest(
      () => ({ group_hash: group.value }),
      (body, signal) => {
        const job = deferred()
        requests.push({ ...job, signal, body })
        return job.promise
      },
    ))
    group.value = '2'
    await nextTick()
    assert.equal(requests[0].signal.aborted, true)
    requests[1].resolve('current')
    requests[0].resolve('late')
    await nextTick()
    assert.equal(result.data.value, 'current')
    user.value = { name: 'new-user' }
    await nextTick()
    assert.equal(result.data.value, undefined)
    requests[2].reject(new Error('failed'))
    await nextTick()
    assert.equal(result.error.value, 'Request failed.')
    result.retry()
    await nextTick()
    assert.equal(requests[3].body.group_hash, '2')
    configureSeqUi({ config: { apiUrl: '/other' } })
    await nextTick()
    assert.equal(requests[3].signal.aborted, true)
    scope.stop()
    assert.equal(requests[4].signal.aborted, true)
  } finally {
    scope.stop()
    configureSeqUi(previous)
  }
})

test('error group requests distinguish short intervals from all time at the ten minute boundary', () => {
  for (const duration of ['0s', '0m', '0h', '599s', '9m']) assert.equal(periodRequest(parsePeriod({ duration })), null)
  for (const duration of ['600s', '10m', '1h']) assert.deepEqual(periodRequest(parsePeriod({ duration })), { duration })
  const from = '2026-01-01T00:01:00.000Z'
  const empty = parsePeriod({ from, to: from, duration: 'all' })
  assert.deepEqual(empty, { from, to: from })
  assert.equal(periodRequest(empty), null)
  assert.equal(periodRequest(parsePeriod({ from, to: '2026-01-01T00:10:59.999Z' })), null)
  const valid = { from, to: '2026-01-01T00:11:00.000Z' }
  assert.deepEqual(periodRequest(parsePeriod(valid)), valid)
})

test('histogram zoom clips axis padding before the minimum check and retains the original reference time', async () => {
  const { histogramSelection } = await jiti.import('#seq-ui/composables/error-groups/period')
  const from = '2026-01-01T12:00:00.000Z'
  const to = '2026-01-01T12:10:00.000Z'
  const start = Date.parse(from)
  const end = Date.parse(to)
  const left = start - 180_000
  const right = end + 180_000
  for (const period of [{ from, to }, { duration: '10m' }]) {
    assert.deepEqual(histogramSelection(period, end, left, right), { from, to })
    assert.equal(histogramSelection(period, end, start + 1, right), undefined)
    assert.equal(histogramSelection(period, end, left, end - 1), undefined)
  }
  assert.deepEqual(histogramSelection(undefined, end, left, right), {
    from: new Date(left).toISOString(), to: new Date(right).toISOString(),
  })
})

test('histogram preserves quiet time around sparse data and uses bucket bounds for all time', async () => {
  const { histogramScale } = await jiti.import('#seq-ui/composables/error-groups/period')
  const from = '2026-01-01T00:00:00Z'
  const to = '2026-01-02T00:00:00Z'
  const min = Date.parse(from)
  const max = Date.parse(to)
  const step = 3600000
  const sample = min + 12 * step
  for (const period of [{ from, to }, { duration: '24h' }]) {
    assert.deepEqual(histogramScale(period, max, 3600, sample, sample), { min, max, step })
  }
  assert.deepEqual(histogramScale(undefined, max, 3600, sample, sample), { min: sample - step, max: sample + step, step })
  assert.deepEqual(histogramScale(undefined, max, 3600, min, sample), { min, max: sample, step })
  assert.equal(histogramScale({ from, to }, max, 0, min, sample), undefined)
})

test('details and chart drop service-specific filters from links without a service', () => {
  const value = groupFilters({ service: ' ', env: 'prod', source: 'worker', release: 'r1', 'filter.zone': 'west' })
  assert.deepEqual(value, { service: '', env: 'prod', source: 'worker', release: '', custom: {} })
  assert.deepEqual(JSON.parse(JSON.stringify(groupBody(value))), { env: 'prod', source: 'worker' })
})

test('detail suggestions reuse group distributions and discard stale draft responses', async t => {
  const { useServiceSuggestions } = await jiti.import('#seq-ui/composables/error-groups/suggestions')
  const previous = useSeqUi()
  const scope = effectScope()
  const requests = []
  t.mock.timers.enable({ apis: ['setTimeout'] })
  t.after(() => {
    scope.stop()
    configureSeqUi(previous)
  })
  configureSeqUi({
    http: Service => new Service({
      post(path, body, { signal }) {
        const job = deferred()
        requests.push({ ...job, signal, path, body })
        return job.promise
      },
    }),
  })
  const group = (id, name) => ({
    group_hash: id,
    distributions: { by_service: [{ value: name }], by_release: [{ value: name + '-1' }] },
  })
  const context = ref({
    id: '42', source: 'worker', applied: groupFilters({ source: 'worker', env: 'prod', service: 'one' }),
    group: group('42', 'one'),
  })
  const service = ref('one')
  const env = ref('prod')
  const suggestions = scope.run(() => useServiceSuggestions(service, env, () => context.value))
  t.mock.timers.tick(300)
  assert.deepEqual(suggestions.services.value, ['one'])
  assert.deepEqual(suggestions.releases.value, ['one-1'])
  assert.equal(requests.length, 0)
  service.value = 'two'
  await nextTick()
  assert.deepEqual(suggestions.releases.value, [])
  t.mock.timers.tick(300)
  assert.equal(requests[0].path, '/errorgroups/v1/details')
  assert.deepEqual(requests[0].body, { group_hash: '42', env: 'prod', source: 'worker', service: 'two' })
  service.value = 'three'
  await nextTick()
  assert.ok(requests[0].signal.aborted)
  t.mock.timers.tick(300)
  requests[1].resolve({ data: group('42', 'three') })
  requests[0].resolve({ data: group('42', 'two') })
  await new Promise(resolve => setImmediate(resolve))
  assert.deepEqual(suggestions.releases.value, ['three-1'])
  context.value.id = '43'
  service.value = 'one'
  await nextTick()
  assert.deepEqual(suggestions.services.value, [])
  context.value.group = group('43', 'four')
  assert.deepEqual(suggestions.services.value, ['four'])
  assert.deepEqual(suggestions.releases.value, ['four-1'])
  service.value = ''
  await nextTick()
  assert.deepEqual(suggestions.releases.value, [])
})
