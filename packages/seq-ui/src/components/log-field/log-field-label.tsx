import { defineComponent } from 'vue'
import { ChevronDown } from 'lucide-vue-next'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '#seq-ui-kit'
import { prop } from '#seq-ui/lib/prop-types'
import { isAdditionalLogColumn } from '#seq-ui/composables/search/use-log-columns'
import type { LogFieldActions } from './actions'

export const LogFieldLabel = defineComponent({
  name: 'LogFieldLabel',
  props: {
    name: prop<string>().required(),
    actions: prop<LogFieldActions>().optional(),
  },
  setup(props, { slots }) {
    return () => {
      const { name, actions } = props
      const additional = isAdditionalLogColumn(name)
      const move = additional ? actions?.moveColumnToStart : undefined
      // Older sources can omit the indexed field list. Never offer synthetic row keys.
      const top = (name === 'message' || additional) &&
        (!actions?.topValueFields?.size || actions.topValueFields.has(name))
        ? actions?.showTopValues : undefined
      const label = slots.default?.() ?? name
      if (!move && !top) return <span>{label}</span>

      const first = name === actions?.visibleColumns?.values().next().value
      const columnLabel = actions?.visibleColumns?.has(name) ? 'Move column to start' : 'Add to table'
      return (
        <DropdownMenu>
          <DropdownMenuTrigger
            aria-label={`Actions for ${name}`}
            class="inline-flex max-w-full items-center gap-1 justify-self-start rounded-sm text-left hover:underline focus-visible:ring-2 focus-visible:ring-ring"
          >
            <span class="wrap-anywhere">{label}</span>
            <ChevronDown aria-hidden="true" size={14} class="shrink-0" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start">
            {top && <DropdownMenuItem whenClick={() => top(name)}>Show top values</DropdownMenuItem>}
            {move && (
              <DropdownMenuItem disabled={first} whenClick={() => move(name)}>
                {first ? 'Already first extra column' : columnLabel}
              </DropdownMenuItem>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      )
    }
  },
})
