import { defineStore } from 'pinia'
import { ref } from 'vue'

import type { Keyword, TextFieldsMap } from '#seq-ui/types/tokens'
import { getApi } from '#seq-ui/api/client'

export const useTokensStore = defineStore('seq-ui/tokens', () => {
	const keywords = ref<Keyword[]>([])
	const textFieldsMap = ref<TextFieldsMap>(Object.create(null))

	const isFieldIndexed = (field: string | null): field is string => {
		return Boolean(field && textFieldsMap.value[field])
	}

	const setKeywords = (newKeywords: Keyword[]) => {
		const sortedKeywords = newKeywords.filter(({ name, type }) => name && type !== 'unknown').sort((a, b) => a.name!.localeCompare(b.name!))

		// Field names can include __proto__ and constructor.
		const indexed: TextFieldsMap = Object.create(null)
		for (const { name, type } of sortedKeywords) {
			if (name && (type === 'text' || type === 'keyword')) indexed[name] = type
		}
		keywords.value = sortedKeywords
		textFieldsMap.value = indexed
	}

	const fetchKeywords = async () => {
		if (keywords.value.length) {
			return
		}
		const result = await getApi().seqUiServer.fetchKeywords()
		setKeywords(result)
	}

	return {
		keywords,
		textFieldsMap,

		isFieldIndexed,
		fetchKeywords,
	}
})
