import { LoaderCircle } from "lucide-vue-next"
import type { PrimitiveProps } from "reka-ui"
import { defineComponent, type HTMLAttributes } from "vue"
import type { ButtonVariants } from "./variants"
import { Primitive } from "reka-ui"
import { cn } from "#seq-ui/lib/utils"
import { buttonVariants } from "./variants"
import { prop } from "#seq-ui/lib/prop-types"

interface Props extends PrimitiveProps {
  variant?: ButtonVariants["variant"]
  size?: ButtonVariants["size"]
  class?: HTMLAttributes["class"]
  whenClick?: HTMLAttributes['onClick']
}

const props = {
  loading: prop<boolean>().optional(),
  disabled: prop<boolean>().optional(),
  variant: prop<Props['variant']>().optional(),
  size: prop<Props['size']>().optional(),
  class: prop<Props['class']>().optional(),
  as: prop<Props['as']>().optional('button'),
  asChild: prop<Props['asChild']>().optional(),
  whenClick: prop<Props['whenClick']>().optional(),
}

export const Button = defineComponent({
  name: 'BaseButton',
  props,
  setup(props, { slots }) {
    return () => (
      <Primitive
        data-slot="button"
        as={props.as}
        asChild={props.asChild}
        aria-busy={props.loading}
        class={cn('cursor-pointer', props.loading != null && 'relative group/busy', buttonVariants({ variant: props.variant, size: props.size }), props.class)}
        //@ts-expect-error interface doesn't have this field
        disabled={props.disabled}
        {...{ onclick: props.whenClick }}
      >
        {props.loading == null || props.asChild ? slots.default?.() : (
          <>
            <span class="inline-flex items-center gap-1.5 transition-opacity duration-150 group-aria-busy/busy:opacity-0 motion-reduce:transition-none">
              {slots.default?.()}
            </span>
            <span aria-hidden="true" class="pointer-events-none absolute inset-0 flex items-center justify-center opacity-0 transition-opacity duration-150 group-aria-busy/busy:opacity-100 motion-reduce:transition-none">
              <LoaderCircle class="size-4 group-aria-busy/busy:motion-safe:animate-spin" />
            </span>
          </>
        )}
      </Primitive>
    )
  }
})
