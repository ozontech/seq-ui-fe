import assert from 'node:assert/strict'
import { test } from 'node:test'
import { jiti } from './setup.mjs'

const { canQueryField } = await jiti.import('#seq-ui/components/log-field/query')
const { parser } = await jiti.import('#seq-ui/components/expression-input/language/parser')

test('query actions accept known scalar fields and preserve zero and false', () => {
  const fields = new Set(['http.status'])
  for (const value of ['ok', 0, false]) assert.ok(canQueryField(fields, 'http.status', value))
  for (const value of [null, undefined, '', '  ', {}, [], NaN]) {
    assert.equal(canQueryField(fields, 'http.status', value), false)
  }
  assert.equal(canQueryField(fields, 'unknown', 1), false)
  for (const key of ['_id', 'timestamp', '_exists_', 'rawTime', '_unique_key', 'key:1 OR other']) {
    assert.equal(canQueryField(new Set(), key, 'value'), false)
    assert.equal(canQueryField(new Set([key]), key, 'value'), false)
  }
})

test('escaped controls and literal asterisks stay in a single quoted value in the editor', () => {
  assert.ok(canQueryField(new Set(['service']), 'service', '\t\n'))
  const query = 'service:"a\\rb\\nc\\td\\*e\\u0000"'
  const values = []
  parser.parse(query).iterate({
    enter(node) {
      assert.ok(!node.type.isError)
      if (node.name === 'QuotedValue') values.push(query.slice(node.from, node.to))
    },
  })
  assert.deepEqual(values, [query.slice('service:'.length)])
})

test('the editor parses an included or excluded dotted field as a single key', () => {
  for (const prefix of ['', 'NOT ']) {
    const query = prefix + 'http.status:"0"'
    const tree = parser.parse(query)
    const keys = []
    tree.iterate({
      enter(node) {
        assert.ok(!node.type.isError)
        if (node.name === 'Key') keys.push(query.slice(node.from, node.to))
      },
    })
    assert.deepEqual(keys, ['http.status'])
  }
})
