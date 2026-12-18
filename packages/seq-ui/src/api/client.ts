import { SeqUiServerService } from "#seq-ui/api/services/seq-ui-server"
import { getSeqUiAdaptersVersion, useSeqUi } from "#seq-ui/adapters"

const createApi = () => {
	const { http, config } = useSeqUi()

	return {
		seqUiServer: http(SeqUiServerService, config.apiUrl),
	}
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
