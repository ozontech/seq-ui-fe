import { defineComponent } from "vue";
import { ComboboxContent, ComboboxPortal, type ComboboxContentProps } from "reka-ui"
import { prop } from "#seq-ui/lib/prop-types";
import { cn } from "#seq-ui/lib/utils"
import { reactiveOmit } from "@vueuse/core";
import { dismissableLayerProps, popperContentProps } from "../common-props";

const props = {
  ...popperContentProps,
  ...dismissableLayerProps,
  align: prop<ComboboxContentProps['align']>().optional('center'),
  sideOffset: prop<ComboboxContentProps['sideOffset']>().optional(4),
  forceMount: prop<ComboboxContentProps['forceMount']>().optional(false),
  position: prop<ComboboxContentProps['position']>().optional('popper'),
  bodyLock: prop<ComboboxContentProps['bodyLock']>().optional(),
}

export const ComboboxList = defineComponent({
  name: 'ComboboxList',
  props,
  setup(props, { slots }) {
    return () => (
      <ComboboxPortal>
        <ComboboxContent
          data-slot="combobox-list"
          {...reactiveOmit(props, 'class')}
          class={cn('z-50 w-[200px] rounded-md border bg-popover text-popover-foreground overflow-hidden shadow-md outline-none seq-ui-dropdown', props.class)}
        >
          {slots.default?.()}
        </ComboboxContent>
      </ComboboxPortal >
    )
  }
})
