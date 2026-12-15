import { defineNuxtPlugin } from '#app'
import axios from 'axios'
import { configureSeqUi } from '#seq-ui/adapters'

export default defineNuxtPlugin({
  dependsOn: ['seq-ui'],
  setup() {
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
