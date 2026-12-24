import assert from 'node:assert/strict'
import { test } from 'node:test'
import { jiti, setup } from './setup.mjs'

const { configureSeqUi } = await jiti.import('#seq-ui/adapters')
const { useTokensStore } = await jiti.import('#seq-ui/stores/tokens')

test('system fields follow the current source and clear before the next catalogue loads', async () => {
  const store = useTokensStore()
  for (const [key, name] of [['system_fields', 'origin'], ['systemFields', 'host']]) {
    const { api } = setup(0)
    api.seqapiV1GetFields = async () => ({ data: {
      fields: [{ name: 'service', type: 'keyword' }],
      [key]: [{ name, type: 'keyword' }],
    } })
    configureSeqUi({ http: () => api })
    assert.equal(store.systemFields.size, 0)
    await store.fetchKeywords()
    assert.deepEqual([...store.systemFields], [name])
    assert.equal(store.isFieldIndexed('service'), true)
  }
})

test('field lookup keeps the last indexed type per name and ignores inherited properties', async () => {
  const fields = [
    { name: 'z', type: 'keyword' }, { name: 'a', type: 'text' }, { name: 'a', type: 'keyword' },
    { name: 'skip', type: 'unknown' }, { name: 'code', type: 'number' }, { type: 'text' },
    { name: '__proto__', type: 'text' }, { name: 'constructor', type: 'keyword' },
  ]
  configureSeqUi({ http: () => ({ fetchKeywords: async () => fields }) })
  const store = useTokensStore()
  assert.equal(store.isFieldIndexed('constructor'), false)
  await store.fetchKeywords()
  const expected = ['z', 'a', 'a', 'code', '__proto__', 'constructor'].sort((a, b) => a.localeCompare(b))
  assert.deepEqual(store.keywords.map(field => field.name), expected)
  assert.deepEqual({ ...store.textFieldsMap }, {
    a: 'keyword', z: 'keyword', ['__proto__']: 'text', constructor: 'keyword',
  })
  for (const key of ['constructor', '__proto__', 'a', 'z']) assert.equal(store.isFieldIndexed(key), true)
  for (const key of [null, 'toString', 'code', 'skip']) assert.equal(store.isFieldIndexed(key), false)
})
