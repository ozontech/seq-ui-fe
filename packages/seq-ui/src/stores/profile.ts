import { ref, computed } from 'vue'
import { defineStore } from 'pinia'

import { getApi } from '#seq-ui/api/client'
import { useSeqUi } from '#seq-ui/adapters'

export const useProfileStore = defineStore('seq-ui/profile', () => {
	const api = getApi()
	const isFetching = ref(false)
	const username = computed(() => useSeqUi().auth.user.value?.name || '')
	const pinned = ref<string[]>([])
	const showOnlyCompareWidget = ref<boolean>(false)

	const getPinned = async () => {
		if (pinned.value.length) {
			return
		}
		pinned.value = await api.seqUiServer.getPinnedFields()
	}

	return {
		isFetching,
		pinned,
		getPinned,
		username,
		showOnlyCompareWidget,
	}
})
