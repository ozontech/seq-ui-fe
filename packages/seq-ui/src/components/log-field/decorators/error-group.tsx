import { RouterLink } from 'vue-router'
import { groupId } from '#seq-ui/composables/error-groups/filters'
import { getSeqUiRouter, SEQ_UI_ROUTES } from '#seq-ui/routes'
import { logSource } from '#seq-ui/helpers/log-source'
import type { Log } from '#seq-ui/types/messages'

export function renderErrorGroupLink(log: Log) {
  const id = groupId(log._group_hash)
  if (!id || typeof log.service !== 'string' || !log.service) return String(log._group_hash ?? '')
  const router = getSeqUiRouter()
  if (!router.hasRoute(SEQ_UI_ROUTES.errorGroup)) return id
  const source = logSource(router.currentRoute.value)
  const query = {
    service: log.service,
    release: typeof log._service_release === 'string' ? log._service_release : undefined,
    ...source.query,
  }
  return (
    <RouterLink class="text-primary underline" to={{ name: SEQ_UI_ROUTES.errorGroup, params: { ...source.params, id }, query }}>
      {id} · Error group
    </RouterLink>
  )
}
