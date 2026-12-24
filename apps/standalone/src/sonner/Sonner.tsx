import { defineComponent } from "vue"
import type { ToasterProps } from "vue-sonner"
import { Toaster } from "vue-sonner"

// Пропсы vue-sonner прокидываются как есть через attrs
export const SonnerToaster = defineComponent<ToasterProps>({
  name: 'SonnerToaster',
  inheritAttrs: false,
  setup(_props, { attrs }) {
    return () => (
      <Toaster
        {...attrs}
        class="toaster group"
        style={{
          '--normal-bg': 'var(--seq-popover)',
          '--normal-text': 'var(--seq-popover-foreground)',
          '--normal-border': 'var(--seq-border)',
        }}
      />
    )
  }
})
