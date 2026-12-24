import { defineComponent, inject, provide, type InjectionKey } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import { TimezonePicker } from '#seq-ui-kit'
import { logSource } from '#seq-ui/helpers/log-source'
import { SEQ_UI_ROUTES } from '#seq-ui/routes'
import { useTimezoneStore } from '#seq-ui/stores/timezone'

// Standalone supplies one persistent header. A host can do the same in its layout.
const hasLayoutHeader: InjectionKey<boolean> = Symbol('seq-ui-layout-header')

export function provideLayoutHeader() {
  provide(hasLayoutHeader, true)
}

export const SeqUiHeader = defineComponent({
  name: 'SeqUiHeader',
  setup(_, { slots }) {
    const router = useRouter()
    const route = useRoute()
    const zone = useTimezoneStore()
    const groups = [SEQ_UI_ROUTES.errorGroups, SEQ_UI_ROUTES.errorGroup, SEQ_UI_ROUTES.errorGroupsTop, SEQ_UI_ROUTES.errorGroupsDiff]

    function section(name: string, label: string, active: boolean) {
      if (!router.hasRoute(name)) return
      return (
        <RouterLink
          to={route.name === name ? route.fullPath : { name, ...logSource(route) }}
          class={['border-b-2 py-2 no-underline hover:text-foreground', active
            ? 'border-primary font-medium text-foreground'
            : 'border-transparent text-muted-foreground']}
        >{label}</RouterLink>
      )
    }

    return () => (
      <header class="seq-ui flex min-w-0 flex-wrap items-center gap-x-5 gap-y-1 border-b border-border px-3 py-1">
        {slots.logo?.()}
        <nav class="flex flex-wrap items-center gap-x-4 text-sm" aria-label="Sections">
          {section(SEQ_UI_ROUTES.search, 'Log search', route.name === SEQ_UI_ROUTES.search || route.name === SEQ_UI_ROUTES.log)}
          {section(SEQ_UI_ROUTES.errorGroups, 'Error groups', groups.some(name => route.name === name))}
        </nav>
        <div class="ml-auto flex max-w-full flex-wrap items-center justify-end gap-2">
          <TimezonePicker value={zone.timezone.name} options={zone.timezonesOptions} whenChange={zone.saveTimezone} />
          {slots.actions?.()}
        </div>
      </header>
    )
  },
})

export const PageHeader = defineComponent({
  name: 'SeqUiPageHeader',
  setup() {
    return inject(hasLayoutHeader, false) ? () => null : () => <SeqUiHeader />
  },
})
