import { createApp } from 'vue'
import { createPinia } from 'pinia'

import { configureSeqUi } from '#seq-ui/adapters'
import { sonnerNotify } from '#seq-ui/adapters/sonner'
import { registerSeqUiRouter } from '#seq-ui/routes'

import { App } from './App'
import router from './router'

const loadConfig = async (): Promise<NonNullable<Window['__CONFIG__']>> => {
  if (window.__CONFIG__) return window.__CONFIG__

  const response = await fetch('/config.json')
  if (!response.ok) throw new Error(`Failed to load /config.json (HTTP ${response.status})`)
  return response.json()
}

const bootstrap = async () => {
  const apiUrl = import.meta.env.DEV ? '/__seq_api/' : (await loadConfig()).SEQ_UI_URL

  configureSeqUi({
    config: { apiUrl },
    notify: sonnerNotify,
  })
  registerSeqUiRouter(router)

  const app = createApp(App)

  app.use(createPinia())
  app.use(router)

  app.mount('#app')
}

bootstrap()
