import type { Router } from 'vue-router'
import { defineNuxtPlugin, useRuntimeConfig } from '#app'

import { configureSeqUi } from '#seq-ui/adapters'
import { registerSeqUiRouter } from '#seq-ui/routes'

// Подключается модулем слоя раньше плагинов хоста: хост переопределяет адаптеры уже после этого
export default defineNuxtPlugin({
	name: 'seq-ui',
	setup(nuxtApp) {
		registerSeqUiRouter(nuxtApp.$router as Router)

		const { apiUrl } = useRuntimeConfig().public.seqUi
		if (apiUrl) {
			configureSeqUi({
				config: { apiUrl },
			})
		}
	},
})
