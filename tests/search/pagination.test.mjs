import assert from 'node:assert/strict'
import { test } from 'node:test'
import { deferred } from './fixture.mjs'
import { jiti, setup } from './setup.mjs'

const { effectScope, ref } = await jiti.import('vue')
const { createRouter, createMemoryHistory } = await jiti.import('vue-router')
const { useLogSearch } = await jiti.import('#seq-ui/composables/search/use-log-search')
const { createSearchNavigation, standaloneCodec } = await jiti.import('#seq-ui/composables/search/use-search-route')
const settle = () => new Promise(resolve => setImmediate(resolve))

async function host(t, path, count = 10, codec) {
  const fixture = setup(count, { maxSearchLimit: 2, ignoreAbort: true })
  const scope = effectScope()
  t.after(() => scope.stop())
  const router = createRouter({ history: createMemoryHistory(), routes: [{ path: '/', name: 'logs', component: {} }] })
  if (path) await router.push(path)
  const contextKey = ref('first')
  let now = Date.parse('2026-01-01T10:00:00Z')
  const search = scope.run(() => useLogSearch({
    getClient: () => fixture.api, now: () => now, contextKey,
    navigation: path ? createSearchNavigation(router, codec) : undefined,
  }))
  const rows = () => fixture.calls.filter(c => c.path.endsWith('/search'))
  await settle()
  return {
    ...fixture, search, router, rows, results: search.results, pages: search.results.pagination,
    contextKey, advance: () => { now += 60000 },
  }
}

test('standalone links distinguish idle, empty searches and widget links', () => {
  for (const page of ['0', '1.2', '1x', ['3', '4'], null]) {
    assert.equal(standaloneCodec.decode({ q: '', page }).results.view.mode, 'scroll')
  }
  assert.equal(standaloneCodec.decode({ page: '3' }).expression, null)
  for (const query of [{ q: '' }, { histogram: 'true' }, { ag: '{"field":"service","fn":"count"}' }]) {
    const link = standaloneCodec.decode({ ...query, page: '3', order: 'asc' })
    assert.deepEqual(link.results, { view: { mode: 'pages', page: 3 }, order: 'asc' })
    assert.equal(link.expression, '')
  }
})

test('without a router each block owns its clock, cursor, selection and preset', async t => {
  const { search, pages, rows, advance, results } = await host(t)
  const other = await host(t)
  const spec = { expression: 'A', range: { from: 900, to: 60 } }
  search.submitSpec(spec)
  other.search.submitSpec(spec)
  await settle()
  const run = search.run.value
  advance()
  search.setQuery('B')
  pages.setMode('pages')
  await settle()
  pages.goToPage(3)
  await settle()
  await results.loadMore()
  assert.equal(search.run.value, run)
  assert.equal(search.draft.value, 'B')
  assert.deepEqual(rows().map(c => c.body.offset), [undefined, 0, 4])
  assert.equal(other.pages.view.value.mode, 'scroll')
  assert.ok(other.results.hasMore.value)
  search.submitSearch()
  await settle()
  assert.equal(search.run.value.requestQuery, 'B')
  assert.equal(search.run.value.from, run.from)
  assert.equal(pages.displayedPage.value, 1)
  pages.setMode('scroll')
  await settle()
  assert.deepEqual(search.interval.toDates(), { from: run.from, to: run.to })
  assert.equal(search.interval.from.value.date.toISOString(), run.from)
  assert.equal(search.interval.to.value.date.toISOString(), run.to)
  assert.ok(search.hasFixedWindow.value)
  search.submitSearch()
  await settle()
  assert.equal(Date.parse(search.run.value.from) - Date.parse(run.from), 60000)
  assert.deepEqual(search.applied.value.range, spec.range)
  assert.deepEqual(search.interval.from.value, { minutes: 15 })
  assert.deepEqual(search.interval.to.value, { minutes: 1 })
  assert.equal(search.hasFixedWindow.value, false)
})

test('scrolling displays fixed dates through history and restores the preset only on editor submission', async t => {
  const { search, pages, advance, router } = await host(t, '/?q=A&from=900&to=60')
  const { from, to } = search.run.value
  const checkFixed = () => {
    assert.equal(search.interval.from.value.date.toISOString(), from)
    assert.equal(search.interval.to.value.date.toISOString(), to)
    assert.deepEqual(router.currentRoute.value.query, { q: 'A', from, to })
    assert.ok(search.hasFixedWindow.value)
  }
  pages.setMode('pages')
  await settle()
  advance()
  pages.setMode('scroll')
  await settle()
  checkFixed()
  search.setQuery('B')
  search.interval.setInterval({ minutes: 30 })
  await settle()
  assert.deepEqual(search.applied.value, { expression: 'B', range: { from: 1800, to: 0 } })
  assert.deepEqual(search.interval.from.value, { minutes: 30 })
  assert.equal(search.hasFixedWindow.value, false)
  router.back()
  await settle()
  checkFixed()
  router.forward()
  await settle()
  assert.deepEqual(search.interval.from.value, { minutes: 30 })
  router.back()
  await settle()
  checkFixed()
  search.submitSearch()
  await settle()
  assert.deepEqual(router.currentRoute.value.query, { q: 'A', from: '900', to: '60' })
  assert.equal(Date.parse(search.run.value.from) - Date.parse(from), 60_000)
  assert.equal(Date.parse(search.run.value.to) - Date.parse(to), 60_000)
  assert.deepEqual(search.interval.from.value, { minutes: 15 })
  assert.deepEqual(search.interval.to.value, { minutes: 1 })
})

test('explicitly applying the fixed dates clears the history preset even when the URL is unchanged', async t => {
  const { search, pages, advance, router } = await host(t, '/?q=A&from=900&to=60')
  const { from, to } = search.run.value
  pages.setMode('pages')
  await settle()
  pages.setMode('scroll')
  await settle()
  const url = router.currentRoute.value.fullPath
  advance()
  search.interval.setInterval(search.interval.from.value, search.interval.to.value)
  await settle()
  assert.equal(router.currentRoute.value.fullPath, url)
  assert.equal(search.hasFixedWindow.value, false)
  search.submitSearch('B')
  await settle()
  router.back()
  await settle()
  assert.equal(search.hasFixedWindow.value, false)
  search.submitSearch()
  await settle()
  assert.deepEqual(search.interval.toDates(), { from, to })
  assert.equal(router.currentRoute.value.fullPath, url)
})

test('a canceled navigation changes neither the run nor its draft, a delayed one waits for confirmation', async t => {
  const { search, pages, rows, router } = await host(t, '/?q=alpha')
  const run = search.run.value
  search.setQuery('beta')
  const remove = router.beforeEach(() => false)
  pages.setMode('pages')
  await settle()
  assert.equal(pages.view.value.mode, 'scroll')
  assert.equal(rows().length, 1)
  remove()
  const gate = deferred()
  router.beforeEach(() => gate.promise)
  pages.setMode('pages')
  await settle()
  assert.equal(rows().length, 1)
  gate.resolve(true)
  await settle()
  assert.equal(rows().length, 2)
  assert.equal(pages.displayedPage.value, 1)
  assert.equal(search.run.value, run)
  assert.equal(search.draft.value, 'beta')
})

test('the last requested page wins even if the previous client ignores abort', async t => {
  const { pages, results, replies, rows } = await host(t, '/?q=A&page=2')
  const old = deferred()
  const current = deferred()
  replies.push(async data => { await old.promise; return data }, async data => { await current.promise; return data })
  pages.goToPage(3)
  await settle()
  pages.goToPage(4)
  await settle()
  assert.ok(rows()[1].signal.aborted)
  const previous = results.data.value
  old.resolve()
  await settle()
  assert.equal(results.data.value, previous)
  assert.equal(pages.displayedPage.value, 2)
  assert.ok(pages.isChangingPage.value)
  current.resolve()
  await settle()
  assert.equal(pages.displayedPage.value, 4)
  assert.equal(pages.pageError.value, undefined)
  assert.equal(pages.isChangingPage.value, false)
  const later = deferred()
  replies.push(() => later.promise)
  pages.goToPage(3)
  await settle()
  pages.goToPage(4)
  await settle()
  later.reject(new Error('late error'))
  await settle()
  assert.equal(pages.pageError.value, undefined)
  assert.equal(pages.displayedPage.value, 4)
  assert.equal(rows().length, 4)
})

test('an unreliable total keeps rows, disables automatic append and can be counted again', async t => {
  const { pages, results, replies, rows } = await host(t, '/?q=A')
  replies.push(data => ({ events: data.events }))
  pages.setMode('pages')
  await settle()
  assert.equal(pages.totalPages.value, null)
  assert.ok(results.warning.value)
  assert.equal(results.data.value.length, 2)
  await results.loadMore()
  await results.retry()
  assert.equal(rows().length, 3)
  assert.ok(rows().at(-1).body.withTotal)
  assert.equal(pages.totalPages.value, 5)
  for (const partialResponse of [true, false]) {
    replies.push(data => ({ events: data.events.slice(0, 1), partialResponse }))
    pages.goToPage(partialResponse ? 2 : 3)
    await settle()
    assert.equal(pages.totalPages.value, null)
    assert.equal(results.data.value.length, 1)
    await results.retry()
    assert.ok(rows().at(-1).body.withTotal)
    assert.equal(pages.totalPages.value, 5)
  }
})

test('an explicit zoom replaces the preset, and an unavailable source suspends page execution', async t => {
  const { search, pages, contextKey, rows, advance } = await host(t, '/?q=A&page=3')
  const window = { from: '2026-01-01T00:00:00.000Z', to: '2026-01-01T00:01:00.000Z' }
  search.setQuery('B')
  search.interval.setInterval({ date: new Date(window.from) }, { date: new Date(window.to) })
  await settle()
  assert.equal(pages.displayedPage.value, 1)
  assert.equal(rows()[1].body.query, 'B')
  assert.deepEqual(search.interval.toDates(), window)
  contextKey.value = null
  await settle()
  assert.equal(search.run.value, null)
  advance()
  contextKey.value = 'second'
  await settle()
  assert.deepEqual(search.interval.toDates(), window)
  assert.ok(rows()[2].body.withTotal)
  pages.setMode('scroll')
  await settle()
  assert.equal(search.interval.from.value.date.toISOString(), window.from)
  assert.equal(search.hasFixedWindow.value, false)
})

test('a host codec without result keys uses local page commands', async t => {
  const codec = {
    decode(query) {
      const { expression, range, widgets } = standaloneCodec.decode(query)
      return { expression, range, widgets }
    },
    encode: (spec, widgets) => standaloneCodec.encode(spec, widgets),
    encodeWidgets: standaloneCodec.encodeWidgets,
  }
  const { router, pages, search } = await host(t, '/?q=A', 8, codec)
  pages.setMode('pages')
  await settle()
  pages.goToPage(2)
  await settle()
  assert.equal(pages.displayedPage.value, 2)
  assert.equal(router.currentRoute.value.fullPath, '/?q=A')
  search.submitSearch('B')
  await settle()
  assert.equal(pages.displayedPage.value, 1)
  assert.equal(search.run.value.requestQuery, 'B')
})

test('zero results and an int32 overflow do not cause intermediate requests', async t => {
  const empty = await host(t, '/?q=&page=1', 0)
  assert.equal(empty.pages.totalPages.value, 0)
  assert.equal(empty.results.phase.value, 'empty')
  empty.pages.goToPage(2)
  await settle()
  assert.equal(empty.rows().length, 1)
  const overflow = await host(t, '/?q=A&page=2147483648&env=test#keep')
  assert.equal(overflow.pages.view.value.mode, 'scroll')
  assert.equal(overflow.rows().length, 1)
  assert.equal(overflow.rows()[0].body.offset, undefined)
  assert.equal(overflow.router.currentRoute.value.query.page, undefined)
  assert.equal(overflow.router.currentRoute.value.query.env, 'test')
})

test('a concurrent widget edit cannot discard a pending result change', async t => {
  const { router, search, pages, rows } = await host(t, '/?q=A&env=test#keep')
  const gate = deferred()
  router.beforeEach(() => gate.promise)
  pages.setMode('pages')
  await settle()
  search.histogram.addHistogram()
  await settle()
  gate.resolve(true)
  await settle()
  const url = router.currentRoute.value
  assert.equal(url.query.histogram, 'true')
  assert.equal(url.query.page, '1')
  assert.equal(url.query.env, 'test')
  assert.equal(url.hash, '#keep')
  assert.equal(rows().length, 2)
  assert.equal(pages.displayedPage.value, 1)
})

test('failure while leaving pages retains page labels and the original rows until retry succeeds', async t => {
  const { pages, results, replies, rows } = await host(t, '/?q=A&page=3')
  const old = results.data.value
  replies.push(() => { throw new Error('Offline') })
  pages.setMode('scroll')
  await settle()
  assert.equal(pages.view.value.mode, 'scroll')
  assert.equal(pages.displayedPage.value, 3)
  assert.ok(pages.pageError.value)
  assert.equal(results.data.value, old)
  await results.loadMore()
  assert.equal(rows().length, 2)
  await results.retry()
  assert.equal(pages.displayedPage.value, null)
  assert.deepEqual(rows()[1].body, rows()[2].body)
  assert.ok(results.hasMore.value)
})

test('an unfinished embedded histogram follows a mode change, then remains unchanged across pages', async t => {
  const { search, pages, replies, rows } = await host(t, '/?q=A&histogram=true')
  const slow = deferred()
  replies.push(() => slow.promise)
  search.submitSearch()
  await settle()
  pages.setMode('pages')
  await settle()
  assert.ok(rows()[1].signal.aborted)
  assert.ok(rows()[2].body.histogram)
  pages.goToPage(2)
  await settle()
  assert.equal(rows()[3].body.histogram, undefined)
  slow.resolve({ events: [] })
  await settle()
  assert.equal(pages.displayedPage.value, 2)
  assert.equal(search.histogram.isLoading.value, false)
})
