import { defineStore } from 'pinia'
import { ref, watch } from 'vue'

import type { Keyword, TextFieldsMap } from '#seq-ui/types/tokens'
import { getApi } from '#seq-ui/api/client'

export const useTokensStore = defineStore('seq-ui/tokens', () => {
	const keywords = ref<Keyword[]>([])
	const systemFields = ref(new Set<string>())
	const textFieldsMap = ref<TextFieldsMap>(Object.create(null))

	const isFieldIndexed = (field: string | null): field is string => {
		return Boolean(field && textFieldsMap.value[field])
	}

	const setKeywords = (newKeywords: Keyword[], system: Keyword[] = []) => {
		const sortedKeywords = newKeywords.filter(({ name, type }) => name && type !== 'unknown').sort((a, b) => a.name!.localeCompare(b.name!))

		// Field names can include __proto__ and constructor.
		const indexed: TextFieldsMap = Object.create(null)
		for (const { name, type } of sortedKeywords) {
			if (name && (type === 'text' || type === 'keyword')) indexed[name] = type
		}
		keywords.value = sortedKeywords
		systemFields.value = new Set(system.flatMap(field => field.name ? [field.name] : []))
		textFieldsMap.value = indexed
	}

	// Hints belong to the current client and account. The previous client
	// may finish after a switch, including when an adapter ignores cancellation.
	let pending: Promise<void> | undefined
	watch(() => getApi().seqUiServer, () => {
		pending = undefined
		setKeywords([])
	}, { flush: 'sync' })

	const fetchKeywords = async () => {
		if (keywords.value.length) return
		if (pending) return pending
		const client = getApi().seqUiServer
		let system: Keyword[] = []
		const request = client.fetchKeywords(fields => { system = fields }).then(fields => {
			if (pending === request) setKeywords(fields, system)
		}).finally(() => {
			if (pending === request) pending = undefined
		})
		pending = request
		return request
	}

	return {
		keywords,
		systemFields,
		textFieldsMap,

		isFieldIndexed,
		fetchKeywords,
	}
})
