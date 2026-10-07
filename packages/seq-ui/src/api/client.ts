import { SeqUiServerService } from "#seq-ui/api/services/seq-ui-server"
import { getSeqUiAdaptersVersion, useSeqUi } from "#seq-ui/adapters"

const createApi = () => {
	const { http, config } = useSeqUi()

	return {
		seqUiServer: http(SeqUiServerService, config.apiUrl),
	}
}

let api: ReturnType<typeof createApi> | null = null
let apiVersion = -1

export const getApi = () => {
	// пересоздаём клиент, если хост переопределил адаптеры после первого запроса
	if (!api || apiVersion !== getSeqUiAdaptersVersion()) {
		api = createApi()
		apiVersion = getSeqUiAdaptersVersion()
	}
	return api
}
