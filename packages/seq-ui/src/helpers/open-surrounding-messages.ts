import { addSeconds, subSeconds } from 'date-fns'
import type { LocationQueryRaw } from 'vue-router'

import type { Message } from '#seq-ui/types/messages'
import { withFieldCondition } from '#seq-ui/helpers/log-query'
import { logSource } from '#seq-ui/helpers/log-source'
import { SEQ_UI_ROUTES, getSeqUiRouter, resolveSeqUiUrl } from '#seq-ui/routes'

export const openSurroundingMessages = (
	message: Message,
	secondsString: string,
	query?: string | null,
) => {
	const seconds = Number(secondsString)
	const from = subSeconds(message.timestamp, seconds).toISOString()
	const to = addSeconds(message.timestamp, seconds).toISOString()
	const route = getSeqUiRouter().currentRoute.value
	const { params } = logSource(route)
	const expression = query ?? ''
	const q = typeof message.service === 'string' && message.service.trim()
		? withFieldCondition(expression, { type: 'add', key: 'service', value: message.service })
		: expression

	const routeQuery: LocationQueryRaw = {
		...route.query,
		// An explicit empty query starts a search even for events without a service.
		q,
		from,
		to,
		rangetype: 'absolute',
	}

	delete routeQuery.page
	delete routeQuery.order
	delete routeQuery.compare
	open(resolveSeqUiUrl({ name: SEQ_UI_ROUTES.search, params, query: routeQuery }))
}
