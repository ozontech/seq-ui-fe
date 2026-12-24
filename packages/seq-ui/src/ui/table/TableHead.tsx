import { defineComponent, type HTMLAttributes } from "vue"
import { cn } from "#seq-ui/lib/utils"
import { prop } from "#seq-ui/lib/prop-types"

const props = {
  style: prop<HTMLAttributes['style']>().optional(),
  class: prop<HTMLAttributes["class"]>().optional(),
  whenClick: prop<(event: MouseEvent) => void>().optional(),
}

export const TableHead = defineComponent({
  name: 'TableHead',
  props,
  setup(props, { slots }) {
    return () => (
      <th
        data-slot="table-head"
        class={cn('text-muted-foreground h-10 px-2 text-left align-middle font-medium whitespace-nowrap [&:has([role=checkbox])]:pr-0 [&>[role=checkbox]]:translate-y-[2px]', props.class)}
        {...{ onclick: props.whenClick, style: props.style }}
      >
        {slots.default?.()}
      </th>
    )
  }
})
