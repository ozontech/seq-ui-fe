import assert from 'node:assert/strict'
import { test } from 'node:test'
import { jiti } from './setup.mjs'

const { createMemoryHistory, createRouter } = await jiti.import('vue-router')
const { withFieldCondition } = await jiti.import('#seq-ui/helpers/log-query')
const { SEQ_UI_ROUTES, registerSeqUiRouter } = await jiti.import('#seq-ui/routes')
const { openSurroundingMessages } = await jiti.import('#seq-ui/helpers/open-surrounding-messages')

test('surrounding logs scope the applied filter to the service and reset the old result position', async t => {
  const router = createRouter({
    history: createMemoryHistory('/console/'),
    routes: [{ name: SEQ_UI_ROUTES.search, path: '/:datasource?', component: {} }],
  })
  await router.push('/west?env=test&q=old&page=4&order=asc&compare=a,b')
  registerSeqUiRouter(router)
  let url
  globalThis.window = { location: { origin: 'https://example.org' } }
  globalThis.open = href => { url = new URL(href) }
  t.after(() => {
    delete globalThis.window
    delete globalThis.open
  })
  const log = { timestamp: '2026-01-01T10:00:00Z', service: 'api' }
  openSurroundingMessages(log, '5', 'level:3 OR level:4')
  assert.equal(url.pathname, '/console/west')
  assert.deepEqual(Object.fromEntries(url.searchParams), {
    env: 'test', q: '(level:3 OR level:4) AND service:"api"',
    from: '2026-01-01T09:59:55.000Z', to: '2026-01-01T10:00:05.000Z', rangetype: 'absolute',
  })
  openSurroundingMessages({ ...log, service: 'a"b*' }, '5', 'message:"timeout"')
  assert.equal(url.searchParams.get('q'), 'message:"timeout" AND service:"a\\"b\\*"')
  openSurroundingMessages(log, '5', '*')
  assert.equal(url.searchParams.get('q'), '* AND service:"api"')
  openSurroundingMessages(log, '5', '')
  assert.equal(url.searchParams.get('q'), 'service:"api"')
  openSurroundingMessages({ ...log, service: undefined }, '5', 'level:3')
  assert.equal(url.searchParams.get('q'), 'level:3')
})

test('service conditions precede trailing comments and pipes outside quoted values', () => {
  const scope = query => withFieldCondition(query, { type: 'add', key: 'service', value: 'api' })
  assert.equal(scope('level:3 or level:4 # comment | ignored'),
    '(level:3 or level:4) AND service:"api" # comment | ignored')
  assert.equal(scope('level:3 # | ignored\nOR level:4 | fields message'),
    '(level:3 # | ignored\nOR level:4) AND service:"api" | fields message')
  assert.equal(scope('(level:3 OR level:4 | fields message)'),
    '((level:3 OR level:4) AND service:"api" | fields message)')
  assert.equal(scope('message:"a\\"|#b" | fields level'), 'message:"a\\"|#b" AND service:"api" | fields level')
  assert.equal(scope("message:'a|#b'"), "message:'a|#b' AND service:\"api\"")
  assert.equal(scope('message:`a|#b` | fields level'), 'message:`a|#b` AND service:"api" | fields level')
})
