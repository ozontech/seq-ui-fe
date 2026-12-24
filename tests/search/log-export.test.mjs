import assert from 'node:assert/strict'
import { test } from 'node:test'
import { deferred } from './fixture.mjs'
import { jiti } from './setup.mjs'

const { generateAndDownloadFile, MAX_BLOB_BYTES } = await jiti.import('#seq-ui/helpers/download-file')
const { useLogExport } = await jiti.import('#seq-ui/composables/search/use-log-export')
const { shallowRef, effectScope, ref } = await jiti.import('vue')
const settle = () => new Promise(resolve => setImmediate(resolve))

function browser(t, writer) {
  const prior = Object.getOwnPropertyDescriptor(globalThis, 'window')
  globalThis.window = {
    isSecureContext: !!writer,
    showSaveFilePicker: async () => ({ createWritable: async () => writer }),
  }
  t.after(() => {
    if (prior) Object.defineProperty(globalThis, 'window', prior)
    else delete globalThis.window
  })
}

function save(request, options) {
  return generateAndDownloadFile({
    filename: 'test.csv', request, signal: new AbortController().signal, onProgress() {}, ...options,
  })
}

test('export awaits each write and the file close, counts bytes across chunk boundaries', async t => {
  const order = []
  const write = deferred()
  const close = deferred()
  const first = new Uint8Array([0xd0])
  const second = new Uint8Array([0x90, 10])
  browser(t, {
    async write(data) { order.push([...data]); await write.promise },
    close() { order.push('close'); return close.promise },
  })
  const stream = new ReadableStream({
    start(c) { c.enqueue(first); c.enqueue(second); c.close() },
  })
  const saving = save(() => new Response(stream, { headers: { 'Content-Length': '3' } }), {
    onProgress: (bytes, total) => order.push([bytes, total]),
  }).then(() => order.push('done'))
  await settle()
  assert.deepEqual(order, [[0xd0]])
  write.resolve()
  await settle()
  assert.deepEqual(order, [[0xd0], [1, 3], [0x90, 10], [3, 3], 'close'])
  close.resolve()
  await saving
  assert.equal(order.at(-1), 'done')
})

test('empty, truncated, HTML, HTTP errors and a broken stream abort the file without committing', async t => {
  let aborted = 0
  let closed = 0
  browser(t, { async abort() { aborted++ }, async write() {}, async close() { closed++ } })
  const responses = [
    new Response(null), new Response(''), new Response('x', { headers: { 'content-length': '2' } }),
    new Response('html', { headers: { 'content-type': 'text/html' } }),
    new Response('forbidden', { status: 403 }),
    new Response(new ReadableStream({ start(c) { c.error(new Error('interrupted')) } })),
  ]
  for (const response of responses) await assert.rejects(save(() => response))
  assert.equal(aborted, responses.length)
  assert.equal(closed, 0)
})

test('browser memory fallback refuses oversized files and cancels the stream', async t => {
  browser(t)
  let cancelled = false
  const body = new ReadableStream({ cancel() { cancelled = true } })
  await assert.rejects(save(() => new Response(body, {
    headers: { 'Content-Length': String(MAX_BLOB_BYTES + 1) },
  })), /64 MiB/)
  assert.equal(cancelled, true)
})

test('a cancelled picker makes no request and a failed close rejects the download', async t => {
  let requested = false
  browser(t, { async write() {}, async abort() {}, async close() { throw new Error('disk full') } })
  const request = () => { requested = true; return new Response('row') }
  await assert.rejects(save(request), /disk full/)
  requested = false
  window.showSaveFilePicker = async () => { throw new DOMException('cancelled', 'AbortError') }
  await assert.rejects(save(request), { name: 'AbortError' })
  assert.equal(requested, false)
})

test('export panels share the quota and cancel stale work when the source changes', async t => {
  browser(t)
  const requests = []
  const client = {
    getLimits: async () => ({ maxExportLimit: 27, maxParallelExportRequests: 1 }),
    streamExport(body, signal) {
      requests.push({ body, signal })
      return new Response(new ReadableStream({}))
    },
  }
  const run = { from: '2026-03-01T10:01:00.002Z', to: '2026-03-01T10:01:01.123Z', requestQuery: 'applied' }
  const current = shallowRef({ client, run })
  const scope = effectScope()
  t.after(() => scope.stop())
  const [a, b] = scope.run(() => [useLogExport(current, ref(['message', 'trace_id'])), useLogExport(current, ref([]))])
  await Promise.all([a.open(), b.open()])
  assert.equal(a.form.limit, '27')
  assert.deepEqual([...a.form.fields], ['message', 'trace_id', 'timestamp', 'level'])
  const task = a.download()
  await settle()
  await a.download()
  await b.download()
  assert.equal(requests.length, 1)
  assert.match(b.error.value, /Parallel/)
  assert.deepEqual(requests[0].body, { query: 'applied', from: run.from, to: run.to, format: 'jsonl', limit: 27, offset: 0 })
  current.value = null
  await task
  assert.equal(requests[0].signal.aborted, true)
  assert.equal(a.isOpen.value, false)
  assert.equal(a.progress.value, undefined)
  assert.equal(a.available.value, false)
})

test('rejected downloads read a bounded reason across UTF-8 chunks without writing an error file', async t => {
  let aborts = 0
  browser(t, { async abort() { aborts++ }, async write() { assert.fail() }, async close() { assert.fail() } })
  const reason = 'Reduce limit ≤ 500'
  const json = new TextEncoder().encode(JSON.stringify({ message: reason }))
  const body = new ReadableStream({
    start(controller) {
      for (const byte of json) controller.enqueue(Uint8Array.of(byte))
      controller.close()
    },
  })
  await assert.rejects(save(() => new Response(body, { status: 400 })), { message: 'Export failed (HTTP 400). ' + reason })
  let cancelled = false
  const huge = new ReadableStream({
    start(controller) { controller.enqueue(new Uint8Array(8193).fill(65)) },
    cancel() { cancelled = true },
  })
  for (const data of [huge, '<html>Login</html>', '{"message":', '{"other":"debug"}']) {
    await assert.rejects(save(() => new Response(data, { status: 400 })), { message: 'Export failed (HTTP 400).' })
  }
  assert.ok(cancelled)
  assert.equal(aborts, 5)
})

test('saved result export explains Axios stream errors and cancels pending diagnostics on close', async t => {
  browser(t)
  const response = data => ({ isAxiosError: true, response: { status: 400, data, headers: {} } })
  let cancelled = false
  const errors = [
    response(new Response('{"message":"Results have expired."}').body),
    response(new ReadableStream({ cancel() { cancelled = true } })),
  ]
  const client = {
    getLimits: async () => ({ maxExportLimit: 30 }),
    async streamExport() { throw errors.shift() },
  }
  const scope = effectScope()
  t.after(() => scope.stop())
  const panel = scope.run(() => useLogExport(shallowRef({ savedId: '123', client }), ref([])))
  await panel.open()
  await panel.download()
  assert.match(panel.error.value, /Results have expired/)
  const pending = panel.download()
  await settle()
  panel.close()
  await pending
  assert.equal(cancelled, true)
  assert.equal(panel.error.value, '')
})

function exportFixture(t) {
  const client = {
    getLimits: async () => ({ maxExportLimit: 50 }),
    async streamExport() { return new Response('row') },
  }
  const run = { from: '2026-01-01T10:00:00Z', to: '2026-01-01T11:00:00Z', requestQuery: 'applied' }
  const active = shallowRef({ client, run })
  const columns = ref(['host'])
  const scope = effectScope()
  t.after(() => scope.stop())
  const panel = scope.run(() => useLogExport(active, columns))
  return { panel, active, client, run, columns }
}

test('reopening an export remembers position within one result but uses the current table columns', async t => {
  const { panel, columns, active, client, run } = exportFixture(t)
  await panel.open()
  Object.assign(panel.form, { format: 'csv', limit: '20', offset: '40', fields: ['custom'] })
  panel.close()
  columns.value = ['trace_id']
  await panel.open()
  assert.deepEqual({ ...panel.form }, {
    query: 'applied', format: 'csv', limit: '20', offset: '40', fields: ['trace_id', 'timestamp', 'level', 'message'],
  })
  active.value = { client, run: { ...run, requestQuery: 'next' } }
  assert.equal(panel.isOpen.value, false)
  await panel.open()
  assert.equal(panel.form.query, 'next')
  assert.equal(panel.form.offset, '0')
  assert.equal(panel.form.limit, '20')
  assert.equal(panel.form.format, 'csv')
  active.value = { client, limitsKey: 'different-source', run }
  await panel.open()
  assert.equal(panel.form.format, 'jsonl')
  assert.equal(panel.form.limit, '50')
})

test('editing a query or range clears only an inherited offset, and invalid positions are discarded', async t => {
  const { panel } = exportFixture(t)
  await panel.open()
  panel.form.offset = '14'
  panel.close()
  await panel.open()
  panel.form.query = 'different'
  assert.equal(panel.form.offset, '0')
  panel.form.offset = '17'
  panel.form.query = 'edited again'
  assert.equal(panel.form.offset, '17')
  panel.close()
  await panel.open()
  assert.equal(panel.form.query, 'applied')
  assert.equal(panel.form.offset, '0')
  panel.form.offset = '19'
  panel.close()
  await panel.open()
  panel.interval.setInterval({ minutes: 30 })
  assert.equal(panel.form.offset, '0')
  panel.form.offset = '5'
  panel.close()
  await panel.open()
  assert.equal(panel.form.offset, '0')
  panel.form.offset = '2147483648'
  panel.form.limit = '51'
  panel.close()
  await panel.open()
  assert.equal(panel.form.limit, '50')
  assert.equal(panel.form.offset, '0')
})

test('saved downloads retain position only for the same result ID', async t => {
  const { panel, active, client } = exportFixture(t)
  active.value = { client, savedId: 'one' }
  await panel.open()
  Object.assign(panel.form, { offset: '8', format: 'csv', limit: '4' })
  panel.close()
  await panel.open()
  assert.equal(panel.form.offset, '8')
  active.value = { client, savedId: 'two' }
  await panel.open()
  assert.equal(panel.form.offset, '0')
  assert.equal(panel.form.limit, '50')
  assert.equal(panel.form.format, 'jsonl')
})
