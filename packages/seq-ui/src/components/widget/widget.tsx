import { prop } from "#seq-ui/lib/prop-types";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "#seq-ui-kit";
import { ArrowDown, ArrowUp, EllipsisVertical, Pencil, RefreshCw, Trash2 } from "lucide-vue-next";
import { defineComponent, type VNode } from "vue";

const props = {
  renderTitle: prop<() => VNode>().optional(),
  whenRefresh: prop<() => void>().optional(),
  whenMoveUp: prop<() => void>().optional(),
  whenMoveDown: prop<() => void>().optional(),
  whenEdit: prop<() => void>().optional(),
  whenDelete: prop<() => void>().optional(),
  whenExport: prop<() => void>().optional(),
}

export const Widget = defineComponent({
  name: 'BaseWidget',
  props,
  setup(props, { slots }) {
    const renderActionsMenu = () => {
      const hasActions = props.whenDelete || props.whenEdit || props.whenRefresh || props.whenMoveUp || props.whenMoveDown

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
      <div class="p-4 rounded-xl border bg-card text-card-foreground shadow w-full flex flex-col gap-[12px]">
        <div class="flex justify-between gap-[12px]">
          {props.renderTitle?.() ?? <div />}
          {renderActionsMenu()}
        </div>
        {slots.default?.()}
      </div>
    )
  }
})
