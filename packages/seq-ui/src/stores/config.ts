import { defineStore } from 'pinia'
import { ref } from 'vue'

import { loadLimits } from '#seq-ui/api/search-limits'
import { getApi } from '#seq-ui/api/client'
import { useSeqUi } from '#seq-ui/adapters'

export const DEFAULT_EXPORT_LIMIT = 100_000

export const LS_TOURS_KEY = 'tours'
export const LS_COLUMNS_KEY = 'columns'

export const useConfigStore = defineStore('seq-ui/config', () => {
	const completedTours = ref <Record<string, boolean>>({})
	const logsLifespan = ref<number | undefined>()
	const exportLimit = ref(DEFAULT_EXPORT_LIMIT)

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
		const client = getApi().seqUiServer
		exportLimit.value = DEFAULT_EXPORT_LIMIT
		const { maxExportLimit } = await loadLimits(client)
		if (client !== getApi().seqUiServer) return
		if (maxExportLimit && Number.isInteger(maxExportLimit) && maxExportLimit > 0) exportLimit.value = maxExportLimit
	}

	const fetchLogsLifespan = async () => {
		const client = getApi().seqUiServer
		logsLifespan.value = undefined
		try {
			const { lifespan } = await client.getLogsLifespan()
			if (client === getApi().seqUiServer && lifespan && lifespan > 0 && Number.isSafeInteger(lifespan)
				&& Number.isFinite(new Date(Date.now() - lifespan * 1000).getTime())) {
				logsLifespan.value = lifespan
			}
		} catch {
			// A missing optional endpoint must not block shorter searches.
		}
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
