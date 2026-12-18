import { fileURLToPath } from 'node:url'
import { createJiti } from 'jiti'
import { searchFixture } from './fixture.mjs'

const src = fileURLToPath(new URL('../../packages/seq-ui/src', import.meta.url))
export const jiti = createJiti(import.meta.url, { alias: { '#seq-ui': src } })
const { createPinia, setActivePinia } = await jiti.import('pinia')
const { SeqUiServerService } = await jiti.import('#seq-ui/api/services/seq-ui-server')
setActivePinia(createPinia())

export function setup(count, options) {
  const fixture = searchFixture(count, options)
  return { ...fixture, api: new SeqUiServerService(fixture.http) }
}
