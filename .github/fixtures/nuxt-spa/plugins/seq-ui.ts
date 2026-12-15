import { defineNuxtPlugin } from '#app'
import axios from 'axios'
import { configureSeqUi } from '#seq-ui/adapters'

export default defineNuxtPlugin({
  dependsOn: ['seq-ui'],
  setup() {
    configureSeqUi({
      config: { apiUrl: '/fixture-api' },
      http: (Service, baseURL) => new Service(axios.create({
        baseURL,
        headers: { 'X-Seq-Fixture': 'host' },
      })),
    })
  },
})
