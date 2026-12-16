import { defineComponent, type ExtractPublicPropTypes } from 'vue'
import {
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogOverlay,
  AlertDialogPortal,
  AlertDialogRoot,
  AlertDialogTitle,
} from 'reka-ui'
import { prop } from '#seq-ui/lib/prop-types'
import { buttonVariants } from '../button'

const props = {
  open: { type: Boolean, required: true },
  title: prop<string>().required(),
  description: prop<string>().required(),
  confirmLabel: prop<string>().optional('Confirm'),
  cancelLabel: prop<string>().optional('Cancel'),
  destructive: Boolean,
  whenConfirm: prop<() => void>().required(),
  whenCancel: prop<() => void>().required(),
} as const

export type ConfirmDialogProps = ExtractPublicPropTypes<typeof props>

export const ConfirmDialog = defineComponent({
  name: 'BaseConfirmDialog',
  props,
  setup(props) {
    // Only Cancel and Escape request a close via Reka. The parent owns both outcomes.
    const whenOpenChange = (open: boolean) => {
      if (!open) props.whenCancel()
    }

    return () => (
      <AlertDialogRoot open={props.open} onUpdate:open={whenOpenChange}>
        <AlertDialogPortal>
          <AlertDialogOverlay class="fixed inset-0 z-50 bg-black/50" />
          <AlertDialogContent
            data-slot="confirm-dialog"
            aria-modal="true"
            class="seq-ui fixed top-1/2 left-1/2 z-50 grid box-border max-h-[90dvh] w-[calc(100%-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 gap-4 overflow-auto rounded-lg border border-border bg-background p-6 text-foreground shadow-lg"
          >
            <AlertDialogTitle class="m-0 text-lg font-semibold wrap-anywhere">
              {props.title}
            </AlertDialogTitle>
            <AlertDialogDescription class="m-0 text-sm wrap-anywhere text-muted-foreground">
              {props.description}
            </AlertDialogDescription>
            <div class="flex flex-wrap justify-end gap-2">
              <AlertDialogCancel class={buttonVariants({ variant: 'outline', class: 'cursor-pointer' })}>
                {props.cancelLabel}
              </AlertDialogCancel>
              <button
                type="button"
                class={buttonVariants({ variant: props.destructive ? 'destructive' : 'default', class: 'cursor-pointer' })}
                onClick={() => props.whenConfirm()}
              >
                {props.confirmLabel}
              </button>
            </div>
          </AlertDialogContent>
        </AlertDialogPortal>
      </AlertDialogRoot>
    )
  },
})
