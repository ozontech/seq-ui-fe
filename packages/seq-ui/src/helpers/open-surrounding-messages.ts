import { addSeconds, subSeconds } from 'date-fns'

import type { Message } from '#seq-ui/types/messages'
import { SEQ_UI_ROUTES, getSeqUiRouter, resolveSeqUiUrl } from '#seq-ui/routes'

export const openSurroundingMessages = (
	message: Message,
	secondsString: string,
	query?: string | null,
) => {
	const seconds = Number(secondsString)
	const from = subSeconds(message.timestamp, seconds).toISOString()
	const to = addSeconds(message.timestamp, seconds).toISOString()
	let q = query || ''
	const oldQuery = getSeqUiRouter().currentRoute.value.query
	if (message.service) {
		if (q.includes(':')) {
			q = q.trim() + ` AND service:"${message.service}"`
		} else {
			q = `service:"${message.service}"`
		}
	}

	const routeQuery: Record<string, string> = {
		...oldQuery,
		// An explicit empty query starts a search even for events without a service.
		q,
		from,
		to,
		rangetype: 'absolute',
	}

	delete routeQuery.page
	delete routeQuery.order
  open(resolveSeqUiUrl({ name: SEQ_UI_ROUTES.search, query: routeQuery }))
}
