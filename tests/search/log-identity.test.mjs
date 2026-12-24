import assert from 'node:assert/strict'
import { test } from 'node:test'
import { jiti, setup } from './setup.mjs'

const { compareLogFields } = await jiti.import('#seq-ui/components/log-compare/diff')
const { normalizeMessage, denormalizeMessage, isSystemLogField } = await jiti.import('#seq-ui/normalizers/events')
const { delayedDocuments } = await jiti.import('#seq-ui/normalizers/delayed-result')
const time = '2026-01-01T00:00:00.123456789Z'
const copy = row => JSON.parse(JSON.stringify(denormalizeMessage(row)))

test('direct log lookup uses the requested ID without confusing it with application data', async () => {
  const { api } = setup(0)
  const id = 'evt/1+x=?#% номер'
  let event = { time, data: { id: 'local', message: 'line' } }
  const calls = []
  api.seqapiV1GetEvent = async path => {
    calls.push(path)
    return { data: { event } }
  }
  for (const invalid of ['', ' ', '.', '..']) assert.equal(await api.fetchMessageById(invalid), null)
  assert.deepEqual(copy(await api.fetchMessageById(id)), { ...event.data, timestamp: time, _id: id })
  assert.deepEqual(calls, [encodeURIComponent(id)])
  event = { time, data: {}, id }
  assert.deepEqual(await api.fetchMessageById(id), normalizeMessage(event))
  event = { time, id: 'other', data: { message: 'wrong event' } }
  await assert.rejects(api.fetchMessageById(id), /Unexpected event ID/)
  event = {}
  assert.equal(await api.fetchMessageById(id), null)
})

async function sources(events) {
  const { api, replies } = setup(0)
  replies.push(() => ({ events }))
  api.seqapiV1GetEvent = async id => ({ data: { event: events.find(e => e.id === id) } })
  const rows = (await api.fetchMessages({ limit: 100 })).events
  const direct = await Promise.all(events.map(e => api.fetchMessageById(e.id)))
  const saved = delayedDocuments({ status: 'done', request: { with_docs: true }, response: { events } })
  assert.deepEqual(rows, direct)
  assert.deepEqual(rows, saved)
  return [rows, direct, saved]
}

test('search, direct links, comparison and saved rows preserve distinct nested IDs and decimals', async () => {
  const events = ['9007199254740992', '9007199254740993'].map((value, i) => ({
    id: 'log-' + i, time,
    data: {
      id: 'client-id', message: '"log message"', payload: '{"id":' + value + '}',
      ratio: '[{"value":0.123456789012345678' + i + '}]',
      tiny: '[-1e-40' + i + ']', large: '-' + value, list: '["test",' + value + ']',
    },
  }))
  for (const pair of await sources(events)) {
    const diff = new Map(compareLogFields(...pair).map(row => [row.key, row]))
    for (const key of ['payload', 'ratio', 'tiny', 'large', 'list']) {
      assert.equal(diff.get(key).status, 'Changed', key)
      assert.equal(diff.get(key).right, events[1].data[key])
    }
    assert.deepEqual(copy(pair[0]), { ...events[0].data, message: 'log message', timestamp: time, _id: 'log-0' })
  }
})

test('field normalization decodes a single layer and keeps wire and typed falsy values', async () => {
  const data = {
    message: 'false', zero: '0', empty: '', emptyList: '[]', nil: 'null', flag: 'false', yes: 'true',
    quoted: '"false"', nested: JSON.stringify('"hello"'), malformed: '"bad\\z"', literal: 'abc',
    actualZero: 0, actualFalse: false, actualNull: null, other: '[ 0, false, null ]',
  }
  for (const [row] of await sources([{ id: 'server', time, data }])) {
    const expected = { ...data, flag: false, yes: true, quoted: 'false', nested: '"hello"' }
    assert.deepEqual(copy(row), { ...expected, id: 'server', timestamp: time })
    assert.equal(Object.hasOwn(copy(row), '_id'), false)
  }
})

test('Copy JSON retains both IDs, the original time and rawTime fields even on a spread row', () => {
  const timestamp = '2026-01-01T03:00:00.123456789+03:00'
  for (const id of ['client', '', 0, false, null]) {
    const data = { message: 'line', id, rawTime: 'clock in the application' }
    const row = normalizeMessage({ time: timestamp, id: 'server', data })
    assert.equal(row._id, 'server')
    assert.deepEqual(copy({ ...row }), { ...data, _id: 'server', timestamp })
  }
  const legacy = { _id: 'legacy', timestamp: 'local', rawTime: new Date(time) }
  assert.deepEqual(copy(legacy), { id: 'legacy', timestamp: legacy.rawTime.toISOString() })
})

test('only synthetic log keys and host timestamps are system fields', () => {
  const row = normalizeMessage({ id: 'server', time, data: { id: 'client', rawTime: 'app clock', _custom: 'user' } })
  const systemKeys = log => Object.keys(log).filter(key => isSystemLogField(log, key))
  assert.deepEqual(systemKeys({ ...row }), ['_id', 'timestamp'])
  assert.deepEqual(systemKeys({ rawTime: time, _unique_key: 'row' }), ['rawTime', '_unique_key'])
})

test('fallback times preserve fractional precision and invalid times fail consistently', () => {
  const row = normalizeMessage({ id: 'log', data: { time: time.slice(0, -1) } })
  assert.equal(row.timestamp, time)
  assert.throws(() => normalizeMessage({ time: 'invalid' }), /Invalid event timestamp/)
  assert.throws(() => normalizeMessage({}), /Invalid event timestamp/)
})

test('comparison keeps key order insignificant for JSON with numbers inside quoted strings', () => {
  const key = 'quote " and 9999999999999999999'
  const one = { payload: JSON.stringify({ key, metric: 0.25, list: [1, 2] }) }
  const two = { payload: JSON.stringify({ list: [1, 2], metric: 0.25, key }) }
  assert.equal(compareLogFields(one, two)[0].status, 'Same')
})
