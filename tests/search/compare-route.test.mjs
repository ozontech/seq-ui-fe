import assert from 'node:assert/strict'
import { test } from 'node:test'
import { jiti, setup } from './setup.mjs'

const { effectScope, ref } = await jiti.import('vue')
const { createRouter, createMemoryHistory } = await jiti.import('vue-router')
const { useLogSearch } = await jiti.import('#seq-ui/composables/search/use-log-search')
const { createSearchNavigation, standaloneCodec } = await jiti.import('#seq-ui/composables/search/use-search-route')
const settle = () => new Promise(resolve => setImmediate(resolve))

test('comparison links restore two distinct IDs without implicitly executing a search', () => {
  for (const compare of [null, '', 'a', 'a,', ',b', 'a,a', 'a,b,c', [null, 'a'], 'a,..']) {
    assert.equal(standaloneCodec.decode({ compare }).compare, undefined)
  }
  for (const ids of [['a', 'b'], ['evt/1+x=', 'evt/2+x='], ['id,a', 'id,b']]) {
    const location = standaloneCodec.decode(standaloneCodec.encodeCompare(ids))
    assert.deepEqual(location.compare, ids)
    assert.equal(location.expression, null)
  }
})

test('comparison waits for a source, handles opaque IDs and clears the old pair on a switch', async t => {
  const { api, http } = setup(0)
  const requests = []
  http.defaults.adapter = async config => {
    requests.push(config.url)
    const id = decodeURIComponent(config.url.split('/').pop())
    const event = { id, time: '2026-01-01T10:00:00Z', data: { message: id } }
    return { data: { event }, status: 200, statusText: 'OK', headers: {}, config }
  }
  const router = createRouter({ history: createMemoryHistory(), routes: [{ path: '/', name: 'logs', component: {} }] })
  const ids = ['evt/1+x=', 'evt/2+x=']
  await router.push({ path: '/', query: { compare: ids.join(','), env: 'one' }, hash: '#keep' })
  const contextKey = ref(null)
  const scope = effectScope()
  t.after(() => scope.stop())
  const search = scope.run(() => useLogSearch({
    contextKey, getClient: () => api, navigation: createSearchNavigation(router),
  }))
  assert.deepEqual(requests, [])
  contextKey.value = 'one'
  await settle()
  assert.deepEqual(requests, ids.map(id => '/seqapi/v1/events/' + encodeURIComponent(id)))
  assert.deepEqual(search.compare.selected.value.map(item => item.log._id), ids)
  contextKey.value = null
  await settle()
  assert.deepEqual(search.compare.ids.value, [])
  assert.deepEqual(router.currentRoute.value.query, { env: 'one' })
  assert.equal(router.currentRoute.value.hash, '#keep')
  contextKey.value = 'two'
  await settle()
  assert.equal(requests.length, 2)
})
