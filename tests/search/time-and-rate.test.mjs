import { test } from 'node:test'
import assert from 'node:assert/strict'
import { jiti } from './setup.mjs'

const { parseWallTime } = await jiti.import('#seq-ui/helpers/timezones')
const { normalizeMessage, denormalizeMessage } = await jiti.import('#seq-ui/normalizers/events')
const { aggregationConfig } = await jiti.import('#seq-ui/composables/search/widget-config')

test('a calendar selection uses the chosen time zone, preserves milliseconds and rejects a DST gap', () => {
  assert.equal(parseWallTime('2026-01-01T04:30:18.123', 'Asia/Kolkata').toISOString(), '2025-12-31T23:00:18.123Z')
  assert.equal(parseWallTime('2026-05-01T02:00', 'Europe/Berlin').toISOString(), '2026-05-01T00:00:00.000Z')
  assert.equal(parseWallTime('2026-03-29T02:30', 'Europe/Berlin'), undefined)
  assert.equal(parseWallTime('', 'UTC'), undefined)
})

test('Copy JSON retains the exact time from normal and saved events', () => {
  const time = '2026-03-01T10:01:00.123456789Z'
  const log = normalizeMessage({ id: 'one', time, data: { message: 'line' } })
  assert.deepEqual(JSON.parse(JSON.stringify(denormalizeMessage(log))), { id: 'one', timestamp: time, message: 'line' })
  assert.equal(denormalizeMessage({ ...log, rawTime: 'original' }).timestamp, 'original')
})

const widget = { fn: 'count', showType: 'linear-chart', field: 'service', bucketRate: '5m' }

test('a rate is only valid on count series, never on a table, distribution or non-count series', () => {
  assert.deepEqual(aggregationConfig(widget), widget)
  for (const change of [{ showType: 'table' }, { showType: 'chart' }, { fn: 'max' },
    { bucketRate: '0s' }, { bucketRate: '5d' }, { bucketRate: '10' }, { bucketRate: '1.5h' }]) {
    assert.equal(aggregationConfig({ ...widget, ...change }).bucketRate, undefined)
  }
})
