import { defineNuxtConfig } from 'nuxt/config'

export default defineNuxtConfig({
  extends: ['@ozontech/seq-ui'],
  ssr: false,
  seqUi: {
    basePath: '/seq',
    slots: {
      LogFieldValue: '~/components/TraceField.vue',
    },
  },
})
