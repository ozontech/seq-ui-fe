// Type-check against the installed package, including hosts without pagination.
import type {
  FetchMessagesRequest, PageRequest, PaginationState, ResultView,
  SearchClient, SearchCodec, SearchNavigation,
} from '#seq-ui/composables/search'

export function legacyHost(
  client: Pick<SearchClient, 'fetchMessages' | 'fetchHistogram' | 'fetchAggregationsChunk'>,
  codec: Pick<SearchCodec, 'decode' | 'encode' | 'encodeWidgets'>,
  navigation: Pick<SearchNavigation, 'current' | 'push' | 'replaceWidgets'>,
): [SearchClient, SearchCodec, SearchNavigation] {
  return [client, codec, navigation]
}

export function checkPagination(state: PaginationState, client: SearchClient) {
  const view: ResultView = state.view.value
  if (view.mode === 'pages') state.goToPage(view.page)
  state.setMode('scroll')
  const positions: PageRequest[] = [{}, { offsetId: 'opaque' }, { offset: 0, withTotal: true }]
  for (const position of positions) {
    const request: FetchMessagesRequest = { ...position, order: 'asc' }
    void client.fetchMessages(request)
  }
  // @ts-expect-error Even a zero offset conflicts with a cursor.
  void client.fetchMessages({ offset: 0, offsetId: 'opaque' })
  // @ts-expect-error Counting is only supported for numbered pages.
  void client.fetchMessages({ offsetId: 'opaque', withTotal: true })
  // @ts-expect-error Scroll mode has no page number.
  const invalid: ResultView = { mode: 'scroll', page: 1 }
  return invalid
}
