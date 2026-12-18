import { computed, defineComponent, ref, useId, watch } from 'vue'
import { Button, Input, Skeleton } from '#seq-ui-kit'
import { getErrorGroupsApi, type ErrorDetails } from '#seq-ui/api/services/error-groups'
import { useServiceSuggestions } from '#seq-ui/composables/error-groups/suggestions'
import { useGroupRequest } from '#seq-ui/composables/error-groups/request'
import type { GroupFilters } from '#seq-ui/composables/error-groups/filters'
import { prop } from '#seq-ui/lib/prop-types'

export const ErrorFilters = defineComponent({
  name: 'ErrorFilters',
  props: {
    value: prop<GroupFilters>().required(),
    groupId: prop<string>().optional(),
    details: prop<ErrorDetails>().optional(),
    whenApply: prop<(value: GroupFilters) => void>().required(),
    serviceRequired: Boolean,
  },
  setup(props) {
    const id = useId()
    const draft = ref(props.value)
    watch(() => JSON.stringify(props.value), () => { draft.value = props.value })
    const service = computed(() => draft.value.service.trim())
    const env = computed(() => draft.value.env.trim())
    const suggestions = useServiceSuggestions(service, env, () => props.groupId ? {
      id: props.groupId, source: draft.value.source.trim(), applied: props.value, group: props.details,
    } : undefined)
    const custom = useGroupRequest(
      () => service.value ? { service: service.value, env: env.value } : undefined,
      (body, signal) => getErrorGroupsApi().filters(body.service, body.env, signal), 250,
    )
    const fields = computed(() => {
      const map = new Map((custom.data.value ?? []).map(item => [item.key, item.values ?? []]))
      for (const key of Object.keys(draft.value.custom)) if (!map.has(key)) map.set(key, [])
      return [...map]
    })
    const fieldCount = ref(0)
    watch([custom.loading, fields], ([loading, current]) => {
      if (!loading) fieldCount.value = current.length
    }, { immediate: true })

    function input(label: string, key: keyof Omit<GroupFilters, 'custom'>, options?: string[]) {
      const list = id + '-' + key
      return (
        <label class="grid min-w-0 flex-1 gap-1 text-sm sm:min-w-36">{label}
          <Input value={draft.value[key]} placeholder={key === 'service' ? 'Service name' : 'Any'}
            {...{
              list: options ? list : undefined, autocomplete: 'off',
              required: key === 'service' && props.serviceRequired, disabled: key === 'release' && !service.value,
            }}
            whenChange={value => {
              const reset = key === 'service' || key === 'env'
              draft.value = { ...draft.value, ...(reset ? { release: '', custom: {} } : {}), [key]: value }
            }} />
          {options && <datalist id={list}>{options.map(option => <option key={option} value={option} />)}</datalist>}
        </label>
      )
    }

    return () => (
      <form class="grid gap-2" onSubmit={(event: Event) => {
        event.preventDefault()
        if (!props.serviceRequired || service.value) props.whenApply(draft.value)
      }}>
        <div class="grid grid-cols-1 items-end gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {input('Service', 'service', suggestions.services.value)}
          {input('Release', 'release', suggestions.releases.value)}
          {input('Environment', 'env')}
          {input('Source', 'source')}
          {fields.value.map(([key, values], index) => (
            <label key={key} class="grid min-w-0 gap-1 text-sm">{key}
              <Input value={Object.hasOwn(draft.value.custom, key) ? draft.value.custom[key] : ''}
                placeholder="Any" {...{ list: id + index, autocomplete: 'off' }}
                whenChange={value => {
                  draft.value = { ...draft.value, custom: { ...draft.value.custom, [key]: value } }
                }} />
              <datalist id={id + index}>{values.map(v => <option key={v} value={v} />)}</datalist>
            </label>
          ))}
          {custom.loading.value && Array.from({ length: fieldCount.value - fields.value.length }, (_, index) => (
            <div key={index} class="grid gap-1" aria-hidden="true">
              <Skeleton class="my-1 h-3 w-1/3" />
              <Skeleton class="h-9" />
            </div>
          ))}
        </div>
        <div class="flex flex-wrap items-center gap-3">
          <Button disabled={props.serviceRequired && !service.value} {...{ type: 'submit' }}>Apply filters</Button>
          {(suggestions.error.value || custom.error.value) && <span role="status" class="text-sm text-muted-foreground">
            Some suggestions are unavailable. You can still enter values manually.
          </span>}
        </div>
      </form>
    )
  },
})
