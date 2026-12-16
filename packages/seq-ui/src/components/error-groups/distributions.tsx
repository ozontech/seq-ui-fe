import { defineComponent } from 'vue'
import { prop } from '#seq-ui/lib/prop-types'
import type { Distribution, ErrorDetails } from '#seq-ui/api/services/error-groups'
import type { GroupFilters } from '#seq-ui/composables/error-groups/filters'

export const GroupDistributions = defineComponent({
  name: 'GroupDistributions',
  props: {
    data: prop<NonNullable<ErrorDetails['distributions']>>().required(),
    filters: prop<GroupFilters>().required(),
    whenApply: prop<(value: GroupFilters) => void>().required(),
  },
  setup(props) {
    function section(label: string, entries: Distribution | undefined, patch: (value: string) => Partial<GroupFilters>) {
      if (!entries?.length) return
      return (
        <section class="grid min-w-0 content-start gap-2 rounded-md border p-4">
          <h3 class="font-medium wrap-anywhere">{label}</h3>
          {entries.map(({ value, percent }) => (
            <button type="button" class="grid gap-1 text-left text-sm hover:text-primary" key={value}
              disabled={!value} onClick={() => props.whenApply({ ...props.filters, ...patch(value) })}>
              <span class="flex justify-between gap-3">
                <span class="wrap-anywhere">{value || 'Unknown'}</span>
                <span class="tabular-nums">{percent}%</span>
              </span>
              <span class="h-1 overflow-hidden rounded-sm bg-muted">
                <span class="block h-full bg-primary" style={{ width: Math.min(100, Math.max(0, percent)) + '%' }} />
              </span>
            </button>
          ))}
        </section>
      )
    }

    return () => {
      const data = props.data
      const sections = [
        section('Service', data.by_service, service => ({ service, release: '', custom: {} })),
        section('Environment', data.by_env, env => ({ env, release: '', custom: {} })),
        props.filters.service && section('Release', data.by_release, release => ({ release })),
        section('Source', data.by_source, source => ({ source })),
        ...Object.entries(data.by_filter ?? {}).map(([key, entries]) => section(key, entries,
          value => ({ custom: { ...props.filters.custom, [key]: value } }))),
      ].filter(Boolean)
      return !!sections.length && (
        <div class="grid gap-3">
          <h2 class="text-lg font-semibold">Distribution of occurrences</h2>
          <div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{sections}</div>
        </div>
      )
    }
  },
})
