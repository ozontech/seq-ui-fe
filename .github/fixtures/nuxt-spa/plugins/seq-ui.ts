import { defineNuxtPlugin } from '#app'
import axios from 'axios'
import { configureSeqUi, useSeqUi } from '#seq-ui/adapters'

export default defineNuxtPlugin({
  dependsOn: ['seq-ui'],
  setup() {
    if (new URLSearchParams(location.search).get('signedIn') === '1') {
      useSeqUi().auth.user.value = { name: 'tester' }
    }
    configureSeqUi({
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
