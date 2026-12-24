import assert from 'node:assert/strict'
import { test } from 'node:test'
import { jiti, setup } from './setup.mjs'

const { createMemoryHistory, createRouter } = await jiti.import('vue-router')
const { createApp, effectScope } = await jiti.import('vue')
const { configureSeqUi } = await jiti.import('#seq-ui/adapters')
const { createSearchNavigation, standaloneCodec } = await jiti.import('#seq-ui/composables/search/use-search-route')
const { useLogSearch } = await jiti.import('#seq-ui/composables/search/use-log-search')
const { jsonField, webUrl } = await jiti.import('#seq-ui/components/log-field/structured-value')
const { formatLogTime } = await jiti.import('#seq-ui/helpers/timezones')
const { repeatInput } = await jiti.import('#seq-ui/composables/delayed/repeat')
const { withFieldCondition } = await jiti.import('#seq-ui/helpers/log-query')
const { useLogActions } = await jiti.import('#seq-ui/composables/use-log-actions')
const { useFieldSearch } = await jiti.import('#seq-ui/composables/use-field-search')
const { SEQ_UI_ROUTES } = await jiti.import('#seq-ui/routes')
const settle = () => new Promise(resolve => setImmediate(resolve))

test('link columns override local preferences without executing a search or rewriting local settings', async t => {
  const storage = new Map([['columns', 'local']])
  configureSeqUi({ storage })
  const router = createRouter({ history: createMemoryHistory(), routes: [{ path: '/', name: 'logs', component: {} }] })
  await router.push('/?columns=service,level,service&columns=_id,level,host#fields')
  const { api, calls } = setup(1)
  const scope = effectScope()
  t.after(() => scope.stop())
  const navigation = createSearchNavigation(router)
  const search = scope.run(() => useLogSearch({ getClient: () => api, navigation, columnStorageKey: 'columns' }))
  const selected = () => search.columns.selected.value
  assert.deepEqual(selected(), ['service', 'level', 'host'])
  assert.equal(search.run.value, null)
  assert.deepEqual(calls, [])
  assert.equal(storage.get('columns'), 'local')
  await router.push('/?q=demo#hash')
  await settle()
  assert.deepEqual(selected(), ['local'])
  const run = search.run.value
  search.setQuery('working draft')
  search.columns.set(['trace', 'service', 'trace'])
  await settle()
  assert.equal(search.run.value, run)
  assert.equal(search.draft.value, 'working draft')
  assert.deepEqual(router.currentRoute.value.query, { q: 'demo', columns: 'trace,service' })
  assert.equal(router.currentRoute.value.hash, '#hash')
  assert.equal(storage.get('columns'), 'trace,service')
  await router.push('/?q=demo&columns=')
  assert.deepEqual(selected(), [])
  await router.push('/?q=demo')
  assert.deepEqual(selected(), ['trace', 'service'])
  assert.equal(calls.filter(c => c.path.endsWith('/search')).length, 1)
  assert.deepEqual(standaloneCodec.decode({ columns: 'timestamp,actions,_id,level,level' }).columns, ['level'])
})

test('overlapping widget and column changes preserve both query fragments', async () => {
  const router = createRouter({ history: createMemoryHistory(), routes: [{ path: '/', name: 'logs', component: {} }] })
  await router.push('/?q=x&env=test#keep')
  const nav = createSearchNavigation(router)
  await Promise.all([
    nav.replaceWidgets({ histogram: true, aggregations: [] }),
    nav.replaceColumns(['b', 'a']),
  ])
  assert.deepEqual(router.currentRoute.value.query, { q: 'x', env: 'test', histogram: 'true', columns: 'b,a' })
  assert.equal(router.currentRoute.value.hash, '#keep')
})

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

test('a field search and service errors keep the optional source and environment across routes', async () => {
  const router = createRouter({
    history: createMemoryHistory('/console/'),
    routes: [
      { name: SEQ_UI_ROUTES.search, path: '/:datasource?', component: {} },
      { name: SEQ_UI_ROUTES.errorGroups, path: '/:datasource?/error-groups', component: {} },
      { name: SEQ_UI_ROUTES.log, path: '/:datasource?/logs/:id', component: {} },
    ],
  })
  await router.push('/west/logs/1?env=qa&compare=a,b&columns=field')
  const app = createApp({}).use(router)
  const range = { from: '2026-01-01T08:00:00Z', to: '2026-01-01T09:00:00Z' }
  const search = app.runWithContext(() => useFieldSearch(() => range))
  const actions = app.runWithContext(() => useLogActions({ service: 'billing' }))
  assert.equal(actions.serviceErrors.value, '/console/west/error-groups?service=billing&env=qa')
  const url = new URL(search('service', 'a\tb\r\nc*'), 'https://example.org')
  assert.equal(url.pathname, '/console/west')
  assert.deepEqual(Object.fromEntries(url.searchParams), { ...range, env: 'qa', q: 'service:"a\\tb\\r\\nc\\*"' })
  await router.push('/logs/1')
  assert.equal(actions.serviceErrors.value, '/console/error-groups?service=billing')
})

test('permalinks keep the host base, datasource and env in history and hash mode', async t => {
  t.after(() => { delete globalThis.window })
  globalThis.window = { location: new URL('https://host.example/console/#/west?q=private') }
  for (const base of ['/console/', '/console/#']) {
    const router = createRouter({
      history: createMemoryHistory(base),
      routes: [
        { name: SEQ_UI_ROUTES.search, path: '/:datasource?', component: {} },
        { name: SEQ_UI_ROUTES.log, path: '/:datasource?/logs/:id', component: {} },
      ],
    })
    await router.push('/west?q=private&env=qa&page=2')
    const app = createApp({}).use(router)
    const actions = id => app.runWithContext(() => useLogActions({ _id: id }))
    const path = base.endsWith('#') ? '/console/#/' : '/console/'
    assert.equal(actions('a/b').permalink.value, 'https://host.example' + path + 'west/logs/a%2Fb?env=qa')
    for (const id of ['', ' ', '.', '..']) {
      const log = actions(id)
      assert.equal(log.permalink.value, '')
      assert.equal(log.openInNewTab(), undefined)
      assert.equal(log.copyPermalink(), undefined)
    }
  }
})

test('live and delayed drafts escape controls, quotes, literal backslashes and wildcard values identically', t => {
  const scope = effectScope()
  t.after(() => scope.stop())
  const { api, calls } = setup(0)
  const search = scope.run(() => useLogSearch({ getClient: () => api }))
  const change = { type: 'add', key: 'service', value: 'a\tb\r\nc"\\n*\u0000' }
  const expected = 'service:"a\\tb\\r\\nc\\"\\\\n\\*\\u0000"'
  search.editQuery(change)
  assert.equal(search.draft.value, expected)
  assert.deepEqual(calls, [])
  const copy = repeatInput({ status: 'done', request: { query: '' } }, [], [], change)
  assert.equal(copy.query, expected)
})

test('saved log refinements prepare independent drafts and leave the task and its layout intact', () => {
  const edit = { key: 'service', value: 'abc "d"\\e', type: 'exclude' }
  const base = 'a OR b'
  assert.equal(withFieldCondition('', { ...edit, type: 'add' }), 'service:"abc \\"d\\"\\\\e"')
  const task = { status: 'done', request: {
    query: base, from: '2026-01-01T00:00:00Z', to: '2026-01-01T01:00:00Z',
    size: 42, retention: '48h', with_docs: true, histogram: { interval: '1m' },
  } }
  const original = structuredClone(task)
  const widgets = Object.freeze([{ field: 'host', fn: 'count' }])
  const exclude = repeatInput(task, widgets, ['service'], edit)
  assert.equal(exclude.query, '(a OR b) AND NOT service:"abc \\"d\\"\\\\e"')
  assert.equal(exclude.retention, '48h')
  assert.equal(exclude.widgets.histogram, true)
  assert.equal(exclude.withDocs, true)
  assert.equal(exclude.size, 42)
  const top = repeatInput(task, widgets, ['service'], { key: 'service', type: 'count' })
  assert.equal(top.query, base)
  assert.deepEqual(top.widgets.aggregations, [...widgets, { field: 'service', fn: 'count' }])
  assert.equal(repeatInput(task, widgets, []).widgets.aggregations.length, 1)
  assert.deepEqual(task, original)
})
