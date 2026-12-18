import assert from 'node:assert/strict'
import { test } from 'node:test'
import { jiti } from './setup.mjs'

const { configureSeqUi } = await jiti.import('#seq-ui/adapters')
const { useLogColumns } = await jiti.import('#seq-ui/composables/search/use-log-columns')

test('moving an extra column adds it once, preserves the other columns and restores their order', () => {
  const saved = new Map()
  configureSeqUi({ storage: saved })
  const columns = useLogColumns('columns')
  columns.set(['service', 'trace.id'])
  columns.moveToStart('status')
  assert.deepEqual(columns.selected.value, ['status', 'service', 'trace.id'])
  columns.moveToStart('trace.id')
  columns.moveToStart('trace.id')
  const expected = ['trace.id', 'status', 'service']
  assert.deepEqual(columns.selected.value, expected)
  assert.deepEqual(useLogColumns('columns').selected.value, expected)
  assert.deepEqual(useLogColumns().selected.value, [])
})

test('fixed and internal fields stay outside the extra columns', () => {
  const columns = useLogColumns()
  const reserved = ['timestamp', 'message', 'actions', '_id', '_unique_key', 'rawTime', '_exists_', '', 'a,b']
  columns.set([...reserved, 'level'])
  for (const name of reserved) columns.moveToStart(name)
  assert.deepEqual(columns.selected.value, ['level'])
})
