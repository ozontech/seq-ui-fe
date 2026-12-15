import { defineStore } from 'pinia'
import { ref } from 'vue'

import { getApi } from '#seq-ui/api/client'
import { useSeqUi } from '#seq-ui/adapters'

export const LS_TOURS_KEY = 'tours'
export const LS_COLUMNS_KEY = 'columns'

export const useConfigStore = defineStore('seq-ui/config', () => {
	const completedTours = ref <Record<string, boolean>>({})
	const logsLifespan = ref<number | undefined>()
	const exportLimit = ref(100_000)

	const setCompletedTours = (tours: Record<string, boolean>) => {
		completedTours.value = tours
	}

	const loadConfig = () => {
		const lsToursValue = useSeqUi().storage.get(LS_TOURS_KEY)
    if (lsToursValue) {
      setCompletedTours(JSON.parse(lsToursValue))
    }
	}

	const fetchLimits = async () => {
		const limits = await getApi().seqUiServer.getLimits()
		exportLimit.value = limits.maxExportLimit || 100_000
	}

	const fetchLogsLifespan = async () => {
		const lifespan = await getApi().seqUiServer.getLogsLifespan()
		logsLifespan.value = lifespan.lifespan
	}

	return {
		completedTours,
		logsLifespan,
		exportLimit,
		setCompletedTours,
		loadConfig,
		fetchLimits,
		fetchLogsLifespan,
	}
})
