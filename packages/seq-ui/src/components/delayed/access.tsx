import { computed, defineComponent, h, type Component } from 'vue'
import { useSeqUi } from '#seq-ui/adapters'
import { PageHeader } from '#seq-ui/components/layout/header'

// Do not mount the page (including its polling and data loaders) before sign-in.
export function withDelayedAccess(page: Component) {
  return defineComponent({
    name: 'DelayedAccess',
    setup() {
      const user = computed(() => useSeqUi().auth.user.value?.name)
      return () => user.value
        ? h(page)
        : (
          <section class="seq-ui grid gap-3">
            <PageHeader />
            <h1 class="m-0 text-2xl font-semibold">Delayed requests</h1>
            <p role="status">Sign in to use delayed requests.</p>
          </section>
        )
    },
  })
}
