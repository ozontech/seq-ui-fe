import assert from 'node:assert/strict'
import { test } from 'node:test'
import { jiti } from './setup.mjs'

const { canQueryField } = await jiti.import('#seq-ui/components/log-field/query')
const { parser } = await jiti.import('#seq-ui/components/expression-input/language/parser')
const { EditorState } = await jiti.import('@codemirror/state')
const { CompletionContext } = await jiti.import('@codemirror/autocomplete')
const { loggingLanguageExtensions } = await jiti.import('#seq-ui/components/expression-input/language')
const { loggingAutocomplete } = await jiti.import('#seq-ui/components/expression-input/language/completion')

function complete(input, name) {
  const keywords = { value: [{ name, type: 'keyword' }] }
  const pos = input.indexOf('|')
  const state = EditorState.create({ doc: input.replace('|', ''), extensions: loggingLanguageExtensions(keywords) })
  const result = loggingAutocomplete(keywords)(new CompletionContext(state, pos, true))
  const option = result?.options.find(item => item.label === name)
  assert.ok(option, input)
  const view = { state, dispatch(change) { this.state = state.update(change).state } }
  option.apply(view, option, result.from, result.to ?? pos)
  const { doc, selection } = view.state
  const caret = selection.main.head
  return doc.sliceString(0, caret) + '|' + doc.sliceString(caret)
}

test('autocomplete replaces the entire field name and leaves an existing value intact', () => {
  assert.equal(complete('level:2 AND http.st|', 'http.status'), 'level:2 AND http.status:"|"')
  assert.equal(complete('x-for|', 'x-forwarded-for'), 'x-forwarded-for:"|"')
  assert.equal(complete('@time|', '@timestamp'), '@timestamp:"|"')
  assert.equal(complete('ser|:"web"', 'service'), 'service|:"web"')
})

test('exists completions close only the opening quote and preserve dotted names', () => {
  assert.equal(complete('_exists_:"http.st|"', 'http.status'), '_exists_:"http.status"|')
  assert.equal(complete("_exists_:'http.st|", 'http.status'), "_exists_:'http.status' |")
  assert.equal(complete('_exists_:se|', 'service'), '_exists_:service |')
  assert.equal(complete('_exists_:http|', 'http.status'), '_exists_:"http.status" |')
})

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
