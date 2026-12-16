import { defineNuxtPlugin } from '#app'
import { ref } from 'vue'
import axios from 'axios'
import { configureSeqUi, useSeqUi } from '#seq-ui/adapters'

export default defineNuxtPlugin({
  dependsOn: ['seq-ui'],
  setup() {
    if (new URLSearchParams(location.search).get('signedIn') === '1') {
      useSeqUi().auth.user.value = { name: 'tester' }
    }
    configureSeqUi({
      auth: {
        user: useSeqUi().auth.user,
        canManageMassExport: ref(new URLSearchParams(location.search).get('admin') === '1'),
      },
      config: { apiUrl: '/fixture-api' },
      http: (Service, baseURL) => {
        const http = axios.create({ baseURL, headers: { 'X-Seq-Fixture': 'host' } })
        // Exercise stale responses from hosts whose transport cannot cancel requests.
        if (new URLSearchParams(location.search).has('ignoreAbort')) {
          http.interceptors.request.use(config => {
            delete config.signal
            return config
          })
        }
        return new Service(http)
      },
    })
  },
})
