import assert from 'node:assert/strict'
import { test } from 'node:test'
import { jiti } from './setup.mjs'

const { effectScope, ref } = await jiti.import('vue')
const { configureSeqUi } = await jiti.import('#seq-ui/adapters')
const { useDelayedFields } = await jiti.import('#seq-ui/composables/delayed/fields')
const { useProfileStore } = await jiti.import('#seq-ui/stores/profile')
const { useTokensStore } = await jiti.import('#seq-ui/stores/tokens')
const settle = () => new Promise(resolve => setImmediate(resolve))

test('a saved result loads pinned fields and switches accounts even when the host reuses its HTTP client', async t => {
  const scope = effectScope()
  t.after(() => scope.stop())
  const user = ref({ name: 'first' })
  let requests = 0
  const client = {
    fetchKeywords: async () => [{ name: user.value.name, type: 'keyword' }],
    getPinnedFields: async () => {
      requests++
      return [user.value.name]
    },
  }
  configureSeqUi({ auth: { user }, http: () => client })
  scope.run(() => useDelayedFields())
  await settle()
  assert.equal(requests, 0)
  const rows = ref([])
  const fields = scope.run(() => useDelayedFields(rows))
  await settle()
  assert.equal(requests, 0)
  rows.value = [{ _id: 'event' }]
  await settle()
  assert.equal(requests, 1)
  assert.deepEqual(useProfileStore().pinned, ['first'])
  assert.deepEqual(fields.value, ['first'])
  user.value = { name: 'second' }
  assert.deepEqual(fields.value, [])
  await settle()
  assert.deepEqual(useProfileStore().pinned, ['second'])
  assert.deepEqual(fields.value, ['second'])
  user.value = null
  assert.deepEqual(fields.value, [])
})

test('saved exports use the same catalogue on list and detail pages, with a row fallback', async t => {
  const scope = effectScope()
  t.after(() => scope.stop())
  const user = ref(null)
  const rows = ref([{ _id: 'first', code: 201, private_field: 41 }])
  let calls = 0
  configureSeqUi({
    auth: { user },
    http: () => ({
      async fetchKeywords() {
        calls++
        if (calls === 1) throw new Error('Catalogue unavailable')
        return [{ name: 'late_field', type: 'keyword' }, { name: 'code', type: 'number' }]
      },
    }),
  })
  const fallback = scope.run(() => useDelayedFields(rows))
  assert.equal(calls, 0)
  user.value = { name: 'tester' }
  await settle()
  assert.equal(calls, 1)
  assert.deepEqual(fallback.value, ['code', 'private_field'])
  const list = scope.run(() => useDelayedFields())
  await settle()
  assert.deepEqual(list.value, ['code', 'late_field'])
  const detail = scope.run(() => useDelayedFields(rows))
  assert.deepEqual(detail.value, ['code', 'late_field', 'private_field'])
  rows.value = [{ _id: 'second', late_field: 'server' }]
  assert.deepEqual(detail.value, list.value)
  assert.equal(useTokensStore().textFieldsMap.late_field, 'keyword')
  assert.equal(calls, 2)
})

test('catalogues are isolated by source and user even if an older request finishes last', async t => {
  const scope = effectScope()
  t.after(() => scope.stop())
  const user = ref({ name: 'first' })
  const pending = []
  configureSeqUi({
    auth: { user },
    config: { apiUrl: '/first' },
    http: () => ({ fetchKeywords: () => new Promise(resolve => pending.push(resolve)) }),
  })
  const names = scope.run(() => useDelayedFields())
  scope.run(() => useDelayedFields())
  await settle()
  assert.equal(pending.length, 1)
  configureSeqUi({ config: { apiUrl: '/second' } })
  await settle()
  assert.equal(pending.length, 2)
  pending[1]([{ name: 'other', type: 'keyword' }])
  await settle()
  pending[0]([{ name: 'stale', type: 'keyword' }])
  await settle()
  assert.deepEqual(names.value, ['other'])
  user.value = { name: 'second' }
  assert.deepEqual(names.value, [])
  await settle()
  assert.equal(pending.length, 3)
  pending[2]([{ name: 'new', type: 'number' }])
  await settle()
  assert.deepEqual(names.value, ['new'])
  user.value = null
  assert.deepEqual(names.value, [])
  await settle()
  assert.equal(pending.length, 3)
})
