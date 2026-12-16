import { computed, type Ref } from 'vue'
import { getErrorGroupsApi, type Distribution, type ErrorDetails } from '#seq-ui/api/services/error-groups'
import type { GroupFilters } from './filters'
import { useGroupRequest } from './request'

type DetailScope = {
  id: string
  source: string
  applied: GroupFilters
  group?: ErrorDetails
}

function options(distribution?: Distribution) {
  const values = [...new Set(distribution?.map(item => item.value).filter(Boolean))]
  return values.length ? values : undefined
}

export function useServiceSuggestions(service: Ref<string>, env: Ref<string>, scope?: () => DetailScope | undefined) {
  // A partial service name should still match the original group options.
  // A service-scoped details response, on the other hand, lists only that service.
  const groupServices = computed(() => {
    const context = scope?.()
    if (!context || context.applied.service || context.applied.env !== env.value ||
      context.applied.source !== context.source || context.group?.group_hash !== context.id) return
    return options(context.group.distributions?.by_service)
  })
  const partialName = computed(() => groupServices.value && service.value.trim() &&
    !groupServices.value.includes(service.value.trim()))

  // General suggestions have no group_hash parameter. Reuse the loaded
  // distribution unless the draft has switched to another service or source.
  const draft = computed(() => {
    const context = scope?.()
    if (!context || partialName.value) return
    const { id, applied, source } = context
    const name = service.value.trim()
    if (name === applied.service && env.value === applied.env && source === applied.source) return
    return { group_hash: id, service: name || undefined, env: env.value || undefined, source: source || undefined }
  })
  const preview = useGroupRequest(
    () => draft.value,
    (body, signal) => getErrorGroupsApi().post<ErrorDetails>('details', body, signal),
    250,
  )
  const local = computed(() => {
    const context = scope?.()
    if (!context) return
    if (partialName.value) return { services: groupServices.value, releases: [] }
    const group = draft.value ? preview.data.value : context.group
    if (group?.group_hash !== context.id) return { services: groupServices.value ?? [], releases: [] }
    return {
      services: groupServices.value ?? options(group.distributions?.by_service),
      releases: service.value.trim() ? options(group.distributions?.by_release) : [],
    }
  })
  const lookup = useGroupRequest(
    () => local.value?.services ? undefined : { query: service.value.trim(), env: env.value },
    ({ query, env }, signal) => getErrorGroupsApi().services(query, env, signal),
    250,
  )
  const versions = useGroupRequest(
    () => !local.value?.releases && service.value.trim() ? { service: service.value.trim(), env: env.value } : undefined,
    ({ service, env }, signal) => getErrorGroupsApi().releases(service, env, signal),
    250,
  )
  return {
    services: computed(() => local.value?.services ?? lookup.data.value ?? []),
    releases: computed(() => local.value?.releases ?? versions.data.value ?? []),
    loading: computed(() => preview.loading.value || lookup.loading.value || versions.loading.value),
    error: computed(() => preview.error.value || lookup.error.value || versions.error.value),
  }
}
