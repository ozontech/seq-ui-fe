import { RequestError } from '#seq-ui/components/request-error'
import { RouterLink, type LocationQueryRaw, type RouteLocationNormalizedLoaded } from 'vue-router'
import { Button, Input } from '#seq-ui-kit'
import { SEQ_UI_ROUTES } from '#seq-ui/routes'
import { logSource } from '#seq-ui/helpers/log-source'
import type { useGroupReport } from '#seq-ui/composables/error-groups/report'

export function reportField(label: string, value: string, whenChange: (value: string) => void, list?: string) {
  return (
    <label class="grid gap-1 text-sm">
      {label}
      <Input value={value} whenChange={whenChange} {...{ list, autocomplete: 'off' }} />
    </label>
  )
}

export function groupLink(
  group: { hash: string; source: string; message: string },
  route: RouteLocationNormalizedLoaded,
  query: LocationQueryRaw,
) {
  const to = {
    name: SEQ_UI_ROUTES.errorGroup,
    params: { ...logSource(route).params, id: group.hash },
    query: { ...query, source: group.source || query.source, returnTo: route.fullPath },
  }
  return (
    <RouterLink class="text-primary underline decoration-muted-foreground/50 underline-offset-4 hover:decoration-current" to={to}>
      {group.message || group.hash}
    </RouterLink>
  )
}

export function reportFooter(report: ReturnType<typeof useGroupReport>, visible: number) {
  const { groups, total, loading, error, retry, hasMore, loadMore } = report
  const count = groups.value.length
  if (error.value) {
    return (
      <RequestError message={error.value}>
        <Button variant="outline" whenClick={retry}>Retry</Button>
      </RequestError>
    )
  }
  if (!count) return loading.value ? null : <p role="status">No error groups found.</p>
  return (
    <div class="flex flex-wrap items-center gap-3 text-sm text-muted-foreground">
      <span role="status">
        {visible < count && `${visible} matching ${visible === 1 ? 'group' : 'groups'}. `}
        Loaded {count}{total.value !== undefined && ` of ${total.value}`} {(total.value ?? count) === 1 ? 'group' : 'groups'}
      </span>
      {hasMore.value && <Button variant="outline" loading={loading.value} disabled={loading.value} whenClick={loadMore}>Load more</Button>}
    </div>
  )
}
