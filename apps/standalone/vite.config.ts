import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { fileURLToPath, URL } from 'node:url'

import { defineConfig, loadEnv, type Plugin } from 'vite'
import vue from '@vitejs/plugin-vue'
import vueJsx from '@vitejs/plugin-vue-jsx'
import vueDevTools from 'vite-plugin-vue-devtools'
import tailwindcss from '@tailwindcss/vite'

// Слой ищется как установленный пакет: в монорепо это симлинк workspace, вне его — пакет из registry
const require = createRequire(import.meta.url)
const seqUiRoot = dirname(require.resolve('@ozontech/seq-ui/package.json'))

// В dev оба загрузчика config.json должны получить один и тот же адрес API.
function anonymousDevApi(mode: string): Plugin | undefined {
  const { SEQ_UI_DEV_API_URL: target } = loadEnv(mode, import.meta.dirname, 'SEQ_UI_DEV_')
  if (!target) return

  return {
    name: 'seq-ui-anonymous-dev-api',
    config: () => ({
      server: {
        proxy: {
          '/__seq_api/': {
            target,
            changeOrigin: true,
            rewrite: path => path.slice('/__seq_api'.length),
            configure(proxy) {
              proxy.on('proxyReq', request => {
                request.removeHeader('authorization')
                request.removeHeader('cookie')
              })
              proxy.on('proxyRes', response => {
                delete response.headers['set-cookie']
              })
            },
          },
        },
      },
    }),
    configureServer(server) {
      server.middlewares.use('/config.json', (_request, response) => {
        response.setHeader('Content-Type', 'application/json')
        response.end(JSON.stringify({ SEQ_UI_URL: '/__seq_api/' }))
      })
    },
  }
}

export default defineConfig(({ command, mode, isPreview }) => ({
  plugins: [
    command === 'serve' && !isPreview && anonymousDevApi(mode),
    vue(),
    vueJsx(),
    vueDevTools(),
    tailwindcss()
  ],
  resolve: {
    alias: {
      '~': fileURLToPath(new URL('./src/', import.meta.url)),
      // те же алиасы, что задаёт Nuxt-модуль слоя
      '#seq-ui-kit': join(seqUiRoot, 'src/ui'),
      '#seq-ui-slots': join(seqUiRoot, 'src/slots'),
      '#seq-ui': join(seqUiRoot, 'src'),
    },
  },
}))
