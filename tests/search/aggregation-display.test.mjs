import assert from 'node:assert/strict'
import { test } from 'node:test'
import { jiti } from './setup.mjs'

const { aggregationDownload, bucketCsv, pieSegments, countUnit } = await jiti.import('#seq-ui/components/aggregations/data')

test('CSV preserves grouped keys, special characters, zeroes and absent quantiles', () => {
  const rows = [
    { name: 'a,"b"\nc', result: 0, quantiles: [0, 0.1] },
    { name: 'none', result: 3 },
  ]
  const metric = { field: 'time', groupBy: 'service,host', quantiles: [0.5, 0.99], fn: 'quantiles' }
  assert.equal(bucketCsv(rows, metric),
    '"service,host",value,quantile 0.5,quantile 0.99\r\n"a,""b""\nc",0,0,0.1\r\nnone,3,,')
  assert.equal(aggregationDownload('sample', rows, metric).format, 'CSV')
  assert.equal(aggregationDownload('sample', [{ name: 'one', result: [] }], metric).format, 'JSON')
})

test('count units use the requested rate or actual chart step, including for sub-minute intervals', () => {
  assert.equal(countUnit({ fn: 'count' }, 1000), ' (cnt/s)')
  assert.equal(countUnit({ fn: 'count' }, 30000), ' (cnt/30s)')
  assert.equal(countUnit({ fn: 'count', bucketRate: '1m' }, 1000), ' (cnt/m)')
  assert.equal(countUnit({ fn: 'avg', bucketRate: '1m' }, 1000), '')
  assert.equal(countUnit({ fn: 'count' }), '')
})

test('other is distinct from an actual bucket named other and includes the one percent boundary', () => {
  const rows = [{ name: 'other', result: 98.5 }, { name: 'x', result: 0.5 }, { name: 'y', result: 1 }]
  const { main, details, combined } = pieSegments(rows, 100)
  assert.equal(main[0], rows[0])
  assert.equal(main[1], combined)
  assert.equal(combined.result, 1.5)
  assert.deepEqual(details, [rows[2], rows[1]])
  assert.equal(pieSegments(rows, 0).details.length, 0)
})

test('other keeps the 50 largest buckets and accounts for the entire remainder without mutating input', () => {
  const rows = Array.from({ length: 60 }, (_, index) => ({ name: String(index), result: index + 1 }))
  const { main, details, combined } = pieSegments(rows, 10000)
  assert.equal(main.length, 1)
  assert.equal(details.length, 51)
  assert.equal(details[0].result, 60)
  assert.equal(details.at(-1).result, 55)
  assert.equal(details.reduce((sum, item) => sum + item.result, 0), combined.result)
  assert.equal(rows[0].result, 1)
})
