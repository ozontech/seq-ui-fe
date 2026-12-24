import { defineConfig } from '@playwright/test'

export default defineConfig({
  use: { baseURL: 'http://127.0.0.1:4173' },
  webServer: {
    command: 'node .output/server/index.mjs',
    env: { HOST: '127.0.0.1', PORT: '4173' },
    url: 'http://127.0.0.1:4173/seq',
  },
})
