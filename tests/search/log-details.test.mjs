import assert from 'node:assert/strict'
import { test } from 'node:test'
import { jiti, setup } from './setup.mjs'

const { jsonField, webUrl } = await jiti.import('#seq-ui/components/log-field/structured-value')
const { formatLogTime } = await jiti.import('#seq-ui/helpers/timezones')

test('nested log JSON retains numeric tokens, duplicate keys and URL safety', () => {
  const root = jsonField(' {"a:b":[9007199254740993, 1.234567890123456789, {"k":"a\\"b"}], "a:b":null } ')
  assert.equal(root.children[0].key, 'a:b')
  const list = root.children[0].children
  assert.deepEqual(list.map(entry => entry.token), ['9007199254740993', '1.234567890123456789', '{'])
  assert.equal(list[2].children[0].token, '"a\\"b"')
  assert.deepEqual(root.children.map(item => item.key), ['a:b', 'a:b'])
  assert.equal(jsonField('[{}]').children[0].children.length, 0)
  for (const plain of ['text', '{bad', '[]', 'null', '{"a":', '[1,]']) assert.equal(jsonField(plain), undefined)
  assert.equal(webUrl('https://example.org/path?q=1'), 'https://example.org/path?q=1')
  for (const text of ['javascript:alert(1)', 'data:text/html,test', '/path', 'https://', 'https://x y']) {
    assert.equal(webUrl(text), undefined)
  }
})

test('formatted timestamps use the chosen date and timezone', () => {
  const time = '2026-01-01T23:01:02.123456789Z'
  assert.equal(formatLogTime(time, 'Asia/Tokyo'), '2026-01-02 08:01:02.123456789')
  assert.equal(formatLogTime(time, 'UTC'), '2026-01-01 23:01:02.123456789')
  assert.equal(formatLogTime('2026-01-02T02:01:02.123456788+03:00', 'UTC'), '2026-01-01 23:01:02.123456788')
  assert.equal(formatLogTime('2026-01-01T23:01:02Z', 'UTC'), '2026-01-01 23:01:02.000')
  assert.equal(formatLogTime('2026-01-01T23:01:02.000001Z', 'UTC'), '2026-01-01 23:01:02.000001')
})
