import { defineComponent, ref, watch } from 'vue'
import { Skeleton } from '#seq-ui-kit'
import { prop } from '#seq-ui/lib/prop-types'

// Keep only the last dimensions during a reload. Do not keep the previous
// account's rows or interactive controls mounted while the source changes.
export const LoadingPanel = defineComponent({
  name: 'LoadingPanel',
  props: {
    loading: Boolean,
    label: prop<string>().required(),
    kind: prop<'table' | 'log' | 'summary'>().optional('table'),
  },
  setup(props, { slots }) {
    const panel = ref<HTMLDivElement>()
    const height = ref<number>()
    watch(() => props.loading, loading => {
      height.value = loading ? panel.value?.getBoundingClientRect().height || undefined : undefined
    })

    function placeholder() {
      if (props.kind === 'summary') return (
        <div class="grid gap-3">
          <Skeleton class="h-7 w-2/3" />
          <div class="grid grid-cols-2 gap-4 sm:grid-cols-4">
            {Array.from({ length: 4 }, (_, i) => (
              <div key={i} class="grid gap-2">
                <Skeleton class="h-3 w-16" />
                <Skeleton class="h-4 w-4/5" />
              </div>
            ))}
          </div>
          <Skeleton class="h-7 w-32" />
        </div>
      )
      if (props.kind === 'log') return (
        <div class="grid gap-2 rounded-md border p-4">
          <div class="mb-1 flex gap-3">
            <Skeleton class="h-9 w-36" /><Skeleton class="h-9 w-32" /><Skeleton class="h-9 w-28" />
          </div>
          {Array.from({ length: 8 }, (_, i) => (
            <div key={i} class="grid grid-cols-[min(36%,14rem)_1fr] gap-4">
              <Skeleton class="h-4 w-2/3" />
              <Skeleton class="h-4" style={{ width: ['45%', '75%', '25%'][i % 3] }} />
            </div>
          ))}
        </div>
      )
      return (
        <div class="divide-y rounded-md border">
          <div class="h-10 bg-muted" />
          {Array.from({ length: 4 }, (_, i) => (
            <div key={i} class="grid grid-cols-[2fr_1fr_1fr] gap-6 p-3">
              <Skeleton class="h-4" /><Skeleton class="h-4 w-2/3" /><Skeleton class="h-4" />
            </div>
          ))}
        </div>
      )
    }

    return () => (
      <div ref={panel} class="min-w-0 empty:hidden" style={props.loading && height.value
        ? { height: height.value + 'px', overflow: 'clip' } : undefined}>
        {props.loading ? (
          <div role="status">
            <span class="sr-only">{props.label}</span>
            <div aria-hidden="true">{placeholder()}</div>
          </div>
        ) : slots.default?.()}
      </div>
    )
  },
})
