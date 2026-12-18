/* eslint-disable @typescript-eslint/no-unused-vars */
import { defineComponent, type HTMLAttributes } from 'vue'
import {
  PopoverPortal,
  PopoverContent as RekaPopoverContent,
  type PopoverContentProps,
  type PointerDownOutsideEvent,
  type FocusOutsideEvent,
} from 'reka-ui'
import { reactiveOmit } from '@vueuse/core'
import { cn } from '#seq-ui/lib/utils'
import { prop } from '#seq-ui/lib/prop-types'

const props = {
  class: prop<HTMLAttributes['class']>().optional(),
  align: prop<PopoverContentProps['align']>().optional('center'),
  collisionPadding: prop<PopoverContentProps['collisionPadding']>().optional(),
  sideOffset: prop<PopoverContentProps['sideOffset']>().optional(4),
}

const emits = {
  escapeKeyDown: (event: KeyboardEvent) => { },
  pointerDownOutside: (event: PointerDownOutsideEvent) => { },
  focusOutside: (event: FocusOutsideEvent) => { },
  interactOutside: (event: PointerDownOutsideEvent | FocusOutsideEvent) => { },
  openAutoFocus: (event: Event) => { },
  closeAutoFocus: (event: Event) => { },
}

export const PopoverContent = defineComponent({
  name: 'PopoverContent',
  inheritAttrs: false,
  props,
  emits,
  setup(props, { attrs, slots }) {
    const delegatedProps = reactiveOmit(props, 'class')

    return () => (
      <PopoverPortal>
        <RekaPopoverContent
          data-slot="popover-content"
          class={cn(
            'bg-popover text-popover-foreground seq-ui-dropdown z-50 w-72 rounded-md border p-4 shadow-md outline-hidden',
            props.class
          )}
          {...attrs}
          {...delegatedProps}
          {...emits}
        >
          {slots.default?.()}
        </RekaPopoverContent>
      </PopoverPortal>
    )
  },
})
