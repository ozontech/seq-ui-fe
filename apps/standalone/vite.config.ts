import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { fileURLToPath, URL } from 'node:url'

import { defineConfig, loadEnv } from 'vite'
import vue from '@vitejs/plugin-vue'
import vueJsx from '@vitejs/plugin-vue-jsx'
import vueDevTools from 'vite-plugin-vue-devtools'
import tailwindcss from '@tailwindcss/vite'

// Слой ищется как установленный пакет: в монорепо это симлинк workspace, вне его — пакет из registry
const require = createRequire(import.meta.url)
const seqUiRoot = dirname(require.resolve('@ozontech/seq-ui/package.json'))

export default defineConfig(({ command, mode, isPreview }) => ({
  plugins: [
    vue(),
    vueJsx(),
    vueDevTools(),
    tailwindcss()
  ],
  server: command === 'serve' && !isPreview ? {
    proxy: {
      '/__seq_api/': {
        target: loadEnv(mode, import.meta.dirname, 'SEQ_UI_DEV_').SEQ_UI_DEV_API_URL || 'http://localhost:1111',
        changeOrigin: true,
        rewrite: path => path.slice('/__seq_api'.length),
      },
    },
  } : undefined,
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
