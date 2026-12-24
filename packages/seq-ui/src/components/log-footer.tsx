import { defineComponent, ref } from 'vue'
import { useElementSize } from '@vueuse/core'
import { prop } from '#seq-ui/lib/prop-types'
import type { LogCompare as CompareState } from '#seq-ui/composables/search/use-log-compare'
import LogCompare from '#seq-ui-slots/LogCompare'

export const LogFooter = defineComponent({
  name: 'LogFooter',
  props: {
    compare: prop<CompareState>().required(),
    appending: Boolean,
    loading: prop<boolean>().optional(false),
  },
  setup(props, { slots }) {
    const footer = ref<HTMLElement>()
    // Leave room after the last row even when the page controls wrap.
    const { height } = useElementSize(footer, undefined, { box: 'border-box' })

    return () => (
      <>
        {!props.loading && <div aria-hidden="true" style={{ height: height.value + 'px' }} />}
        <div ref={footer} role="group" aria-label="Log controls"
          class="fixed right-3 bottom-3 z-20 flex max-h-[45dvh] max-w-[calc(100vw-1.5rem)] flex-wrap items-center justify-end gap-2 overflow-y-auto rounded-xl border bg-popover p-2 text-popover-foreground shadow-lg sm:right-8 sm:bottom-6 [&>*]:min-w-0">
          {props.appending && <div aria-hidden="true" class="pointer-events-none absolute inset-x-0 top-0 h-0.5 bg-primary/50 motion-safe:animate-pulse" />}
          {slots.default?.()}
          <LogCompare compare={props.compare} />
        </div>
      </>
    )
  },
})
