import { prop } from "#seq-ui/lib/prop-types";
import {
  Button, DialogClose, DialogContent, DialogDescription, DialogOverlay, DialogPortal,
  DialogRoot, DialogTitle, DialogTrigger,
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger,
} from '#seq-ui-kit'
import { ArrowDown, ArrowUp, Download, EllipsisVertical, Maximize, Minimize, Pencil, RefreshCw, Trash2 } from 'lucide-vue-next'
import { defineComponent, ref, Teleport, type VNode } from 'vue'
import { useWidgetResize, type ResizeOptions } from './resize'

const props = {
  renderTitle: prop<() => VNode>().optional(),
  fullscreenable: prop<boolean>().optional(false),
  resize: prop<ResizeOptions>().optional(),
  whenRefresh: prop<() => void>().optional(),
  whenMoveUp: prop<() => void>().optional(),
  whenMoveDown: prop<() => void>().optional(),
  whenEdit: prop<() => void>().optional(),
  whenDelete: prop<() => void>().optional(),
  whenExport: prop<() => void>().optional(),
  download: prop<{ format: 'CSV' | 'JSON'; run: () => void }>().optional(),
}

export const Widget = defineComponent({
  name: 'BaseWidget',
  props,
  setup(props, { slots }) {
    const { root, style, renderControls } = useWidgetResize(props)
    const dialogBody = ref<HTMLDivElement>()
    const renderFullscreen = () => (
      <DialogRoot>
        <DialogTrigger asChild>
          <Button size="icon" variant="ghost" class="size-7" aria-label="Enter fullscreen">
            <Maximize aria-hidden="true" />
          </Button>
        </DialogTrigger>
        <DialogPortal>
          <DialogOverlay class="fixed inset-0 z-50 bg-background" />
          <DialogContent class="seq-ui fixed inset-0 z-50 box-border flex flex-col gap-3 bg-card text-card-foreground p-4">
            <div class="flex items-center justify-between gap-3">
              <DialogTitle asChild>{props.renderTitle?.()}</DialogTitle>
              <DialogClose asChild>
                <Button size="icon" variant="ghost" aria-label="Exit fullscreen">
                  <Minimize aria-hidden="true" />
                </Button>
              </DialogClose>
            </div>
            <DialogDescription class="sr-only">Press Escape to exit fullscreen.</DialogDescription>
            <div ref={dialogBody} class="min-h-0 flex-1 overflow-auto" style={{ '--seq-widget-content-height': '100%' }} />
          </DialogContent>
        </DialogPortal>
      </DialogRoot>
    )

    const renderActionsMenu = () => {
      const hasActions = props.download || props.whenDelete || props.whenEdit || props.whenRefresh || props.whenMoveUp || props.whenMoveDown

      if (!hasActions) {
        return
      }

      return (
        <DropdownMenu>
          <DropdownMenuTrigger aria-label="Widget actions" class="cursor-pointer">
            <EllipsisVertical class="flex" size={16} />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            {props.whenEdit && (
              <DropdownMenuItem whenClick={props.whenEdit}>
                <Pencil size={16} /> Edit
              </DropdownMenuItem>
            )}
            {props.whenRefresh && (
              <DropdownMenuItem whenClick={props.whenRefresh}>
                <RefreshCw size={16} /> Refresh
              </DropdownMenuItem>
            )}
            {props.download && (
              <DropdownMenuItem whenClick={props.download.run}>
                <Download size={16} /> Download {props.download.format}
              </DropdownMenuItem>
            )}
            {props.whenMoveUp && (
              <DropdownMenuItem whenClick={props.whenMoveUp}>
                <ArrowUp size={16} /> Move up
              </DropdownMenuItem>
            )}
            {props.whenMoveDown && (
              <DropdownMenuItem whenClick={props.whenMoveDown}>
                <ArrowDown size={16} /> Move down
              </DropdownMenuItem>
            )}
            {props.whenDelete && (
              <DropdownMenuItem whenClick={props.whenDelete}>
                <Trash2 size={16} /> Delete
              </DropdownMenuItem>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      )
    }

    // todo: add error boundary
    return () => (
      <div ref={root} style={style.value}
        class="relative box-border min-w-0 p-4 rounded-xl border bg-card text-card-foreground shadow w-full flex flex-col gap-[12px]">
        <div class="flex shrink-0 items-center justify-between gap-[12px]">
          {props.renderTitle?.() ?? <div />}
          <div class="flex items-center gap-1">
            {props.fullscreenable && renderFullscreen()}
            {renderActionsMenu()}
          </div>
        </div>
        {/* Move the live chart, including its local selection, instead of mounting a second copy. */}
        <Teleport disabled={!dialogBody.value} to={dialogBody.value ?? 'body'}>
          {slots.default?.()}
        </Teleport>
        {renderControls()}
      </div>
    )
  }
})
