import { createApp } from 'vue'
import { createPinia } from 'pinia'

import { configureSeqUi } from '#seq-ui/adapters'
import { sonnerNotify } from '#seq-ui/adapters/sonner'
import { registerSeqUiRouter } from '#seq-ui/routes'

import { App } from './App'
import router from './router'

// В проде config.sh пишет config.js синхронно, в dev public/config.js догружает config.json асинхронно
const loadConfig = async (): Promise<Window['__CONFIG__']> => {
  return window.__CONFIG__ ?? fetch(new URL('/config.json', document.location.origin)).then((response) => response.json())
}

const bootstrap = async () => {
  const config = await loadConfig()

  // Адаптеры standalone-сборки: адрес бэкенда из конфига, уведомления через vue-sonner,
  // авторизации нет (дефолт ядра)
  configureSeqUi({
    config: {
      apiUrl: config.SEQ_UI_URL,
    },
    notify: sonnerNotify,
  })
  registerSeqUiRouter(router)

  const app = createApp(App)

  app.use(createPinia())
  app.use(router)

  app.mount('#app')
}

bootstrap()
