import { ref, computed, watch } from 'vue'
import { defineStore } from 'pinia'

import { getApi } from '#seq-ui/api/client'
import { useSeqUi } from '#seq-ui/adapters'

export const useProfileStore = defineStore('seq-ui/profile', () => {
	const isFetching = ref(false)
	const username = computed(() => useSeqUi().auth.user.value?.name || '')
	const pinned = ref<string[]>([])
	const showOnlyCompareWidget = ref<boolean>(false)

	// A resolved request caches even an empty list for the current source and account.
	let pinnedRequest: Promise<void> | undefined
	watch(getApi, () => {
		pinnedRequest = undefined
		pinned.value = []
	}, { flush: 'sync' })

	const getPinned = async () => {
		if (pinnedRequest) return pinnedRequest
		const request = getApi().seqUiServer.getPinnedFields().then(fields => {
			if (pinnedRequest === request) pinned.value = fields
		}).catch(error => {
			if (pinnedRequest === request) pinnedRequest = undefined
			throw error
		})
		pinnedRequest = request
		return request
	}

	return {
		isFetching,
		pinned,
		getPinned,
		username,
		showOnlyCompareWidget,
	}
})
