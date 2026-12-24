import { defineNuxtConfig } from 'nuxt/config'

export default defineNuxtConfig({
  extends: ['@ozontech/seq-ui'],
  ssr: false,
  seqUi: {
    basePath: '/seq',
    slots: {
      LogPagination: '~/components/HostLogPagination',
      SearchControls: '~/components/HostSearchControls',
      LogFieldValue: '~/components/TraceField.vue',
    },
  },
})
