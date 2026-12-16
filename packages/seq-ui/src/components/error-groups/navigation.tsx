import { defineComponent } from 'vue'
import { RouterLink, useRoute } from 'vue-router'
import { PageHeader } from '#seq-ui/components/layout/header'
import { logSource } from '#seq-ui/helpers/log-source'
import { SEQ_UI_ROUTES } from '#seq-ui/routes'

export const ErrorNavigation = defineComponent({
  name: 'ErrorNavigation',
  setup() {
    const route = useRoute()
    return () => {
      const { service, source, order, from, to, duration, release } = route.query
      const { params, query } = logSource(route)
      const common = { source, ...query }
      const period = { from, to, duration }
      const tabs = [
        { name: SEQ_UI_ROUTES.errorGroups, label: 'Group list', query: { ...common, ...period, service, order } },
        { name: SEQ_UI_ROUTES.errorGroupsTop, label: 'Top groups', query: { ...common, ...period } },
        { name: SEQ_UI_ROUTES.errorGroupsDiff, label: 'Compare releases', query: { ...common, service, order, release1: release } },
      ]
      return (
        <>
          <PageHeader />
          <nav class="flex flex-wrap gap-4 border-b text-sm" aria-label="Error group reports">
            {tabs.map(({ name, query, label }) => (
              <RouterLink key={name} to={route.name === name ? route.fullPath : { name, params, query }}
                class="no-underline border-b-2 border-transparent py-2 text-muted-foreground hover:text-foreground"
                activeClass="!border-primary !text-foreground font-medium">{label}</RouterLink>
            ))}
          </nav>
        </>
      )
    }
  },
})
