import assert from 'node:assert/strict'
import { test } from 'node:test'
import { deferred } from './fixture.mjs'
import { jiti } from './setup.mjs'

const { effectScope, nextTick, ref } = await jiti.import('vue')
const { createPinia, disposePinia, setActivePinia } = await jiti.import('pinia')
const { configureSeqUi } = await jiti.import('#seq-ui/adapters')
const { useLogById } = await jiti.import('#seq-ui/composables/use-log-by-id')
const { useSearchMetadata } = await jiti.import('#seq-ui/composables/search/use-search-metadata')
const { useProfileStore } = await jiti.import('#seq-ui/stores/profile')
const { useConfigStore } = await jiti.import('#seq-ui/stores/config')
const settle = () => new Promise(resolve => setImmediate(resolve))

test.beforeEach(t => {
  const pinia = createPinia()
  setActivePinia(pinia)
  t.after(() => disposePinia(pinia))
})

test('a direct log reloads the same ID on user and source changes and ignores late replies', async t => {
  const calls = []
  const user = ref({ name: 'first' })
  configureSeqUi({
    auth: { user }, config: { apiUrl: '/west' },
    http: (_, url) => ({
      fetchMessageById(id, signal) {
        const request = deferred()
        calls.push({ id, url, user: user.value.name, signal, ...request })
        return request.promise
      },
    }),
  })
  const scope = effectScope()
  t.after(() => scope.stop())
  const { state } = scope.run(() => useLogById('event'))
  calls[0].resolve({ _id: 'event', message: 'first' })
  await settle()
  assert.equal(state.value.log.message, 'first')
  user.value = { name: 'second' }
  await nextTick()
  assert.deepEqual(state.value, { status: 'loading' })
  configureSeqUi({ config: { apiUrl: '/east' } })
  await nextTick()
  assert.deepEqual(calls.map(c => [c.id, c.url, c.user]), [
    ['event', '/west', 'first'], ['event', '/west', 'second'], ['event', '/east', 'second'],
  ])
  assert.equal(calls[1].signal.aborted, true)
  calls[2].resolve({ _id: 'event', message: 'east' })
  await settle()
  calls[1].resolve({ _id: 'event', message: 'stale' })
  await settle()
  assert.equal(state.value.log.message, 'east')
})

test('search refreshes pins per source and account without letting late replies overwrite them', async t => {
  const user = ref({ name: 'first' })
  const calls = []
  // The host may reuse one client across account changes.
  const client = {
    fetchKeywords: async () => [],
    getPinnedFields() {
      const request = deferred()
      calls.push(request)
      return request.promise
    },
  }
  configureSeqUi({ auth: { user }, config: { apiUrl: '/west' }, http: () => client })
  const scope = effectScope()
  t.after(() => scope.stop())
  const profile = useProfileStore()
  scope.run(useSearchMetadata)
  await settle()
  calls[0].resolve(['first'])
  await settle()
  assert.deepEqual(profile.pinned, ['first'])
  user.value = { name: 'second' }
  assert.deepEqual(profile.pinned, [])
  await settle()
  configureSeqUi({ config: { apiUrl: '/east' } })
  await settle()
  assert.equal(calls.length, 3)
  calls[2].resolve(['east'])
  await settle()
  calls[1].resolve(['late'])
  await settle()
  assert.deepEqual(profile.pinned, ['east'])
})

test('concurrent pin reads share a request, retry failures and cache a successful empty list', async () => {
  const calls = []
  configureSeqUi({ http: () => ({
    getPinnedFields() {
      const request = deferred()
      calls.push(request)
      return request.promise
    },
  }) })
  const profile = useProfileStore()
  const first = profile.getPinned()
  const second = profile.getPinned()
  assert.equal(calls.length, 1)
  calls[0].reject(new Error('offline'))
  await Promise.all([assert.rejects(first, /offline/), assert.rejects(second, /offline/)])
  const retried = profile.getPinned()
  calls[1].resolve([])
  await retried
  await profile.getPinned()
  assert.equal(calls.length, 2)
  assert.deepEqual(profile.pinned, [])
})

test('limits refresh on account changes even when the host reuses one client', async t => {
  const user = ref({ name: 'first' })
  const calls = []
  const client = {
    fetchKeywords: async () => [],
    getPinnedFields: async () => [],
    getLimits() {
      const request = deferred()
      calls.push(request)
      return request.promise
    },
  }
  configureSeqUi({ auth: { user }, http: () => client })
  const scope = effectScope()
  t.after(() => scope.stop())
  scope.run(useSearchMetadata)
  await settle()
  user.value = { name: 'second' }
  await settle()
  assert.equal(calls.length, 2)
  calls[1].resolve({ maxExportLimit: 100 })
  await settle()
  calls[0].resolve({ maxExportLimit: 10000 })
  await settle()
  assert.equal(useConfigStore().exportLimit, 100)
})
