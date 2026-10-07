import { computed, toValue, type MaybeRefOrGetter } from 'vue'
import { useRoute } from 'vue-router'

import type { Log } from '#seq-ui/types/messages'
import { useSeqUi } from '#seq-ui/adapters'
import { SEQ_UI_ROUTES, resolveSeqUiUrl } from '#seq-ui/routes'
import { copyObjectToClipboard, copyToClipboard } from '#seq-ui/helpers/clipboard'
import { denormalizeMessage } from '#seq-ui/normalizers/events'
import { openSurroundingMessages } from '#seq-ui/helpers/open-surrounding-messages'

export const SURROUNDING_MESSAGES_OPTIONS = [
	{ label: '1 second', value: '1' },
	{ label: '5 seconds', value: '5' },
	{ label: '10 seconds', value: '10' },
	{ label: '30 seconds', value: '30' },
	{ label: '1 minute', value: '60' },
	{ label: '5 minutes', value: '300' },
]

/** Действия над логом для карточки лога: дефолтной и любой, которую подставит хост */
export const useLogActions = (log: MaybeRefOrGetter<Log>, query?: MaybeRefOrGetter<string | undefined>) => {
	const route = useRoute()

	const isLogPage = computed(() => route.name === SEQ_UI_ROUTES.log)

	const permalink = computed(() => {
		return resolveSeqUiUrl({ name: SEQ_UI_ROUTES.log, params: { id: toValue(log)._id } })
	})

	const openInNewTab = () => {
		window.open(permalink.value)
	}

	const copyPermalink = () => {
		copyToClipboard(permalink.value)
		useSeqUi().notify.info('The link is successfully copied')
	}

	const copyJson = () => {
		copyObjectToClipboard(denormalizeMessage(toValue(log)))
		useSeqUi().notify.info('JSON successfully copied')
	}

	const openSurrounding = (seconds: string) => {
		openSurroundingMessages(toValue(log), seconds, toValue(query))
	}

	return {
		isLogPage,
		permalink,
		openInNewTab,
		copyPermalink,
		copyJson,
		openSurrounding,
		surroundingOptions: SURROUNDING_MESSAGES_OPTIONS,
	}
}
