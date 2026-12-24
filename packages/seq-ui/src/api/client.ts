import { SeqUiServerService } from "#seq-ui/api/services/seq-ui-server"
import { getSeqUiAdaptersVersion, useSeqUi } from "#seq-ui/adapters"
import { clearLimits } from "#seq-ui/api/search-limits"

const createApi = () => {
	const { http, config } = useSeqUi()

	const seqUiServer = http(SeqUiServerService, config.apiUrl)
	// A host can return the same client for a different source or account.
	clearLimits(seqUiServer)
	return { seqUiServer }
}

let cached: {
	version: number
	url: string
	user: string | undefined
	api: ReturnType<typeof createApi>
} | undefined

export const getApi = () => {
	const { config, auth } = useSeqUi()
	const version = getSeqUiAdaptersVersion()
	const user = auth.user.value?.name
	if (!cached || cached.version !== version || cached.url !== config.apiUrl || cached.user !== user) {
		cached = { version, url: config.apiUrl, user, api: createApi() }
	}
	return cached.api
}
