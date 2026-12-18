import { defineComponent } from 'vue'
import { ChartNoAxesColumn, ChevronDown, Columns2, ExternalLink, Minus, Plus } from 'lucide-vue-next'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '#seq-ui-kit'
import { prop } from '#seq-ui/lib/prop-types'
import { isAdditionalLogColumn } from '#seq-ui/composables/search/use-log-columns'
import type { LogFieldActions } from './actions'
import { canQueryField, type LogFieldQuery } from './query'

export const LogFieldLabel = defineComponent({
  name: 'LogFieldLabel',
  props: {
    name: prop<string>().required(),
    value: prop<unknown>().optional(),
    query: prop<LogFieldQuery>().optional(),
    actions: prop<LogFieldActions>().optional(),
  },
  setup(props, { slots }) {
    return () => {
      const { name, actions, value, query } = props
      const editable = query && canQueryField(query.fields, name, value)
      const href = editable ? query.searchHref?.(name, String(value)) : undefined
      const additional = isAdditionalLogColumn(name)
      const move = additional ? actions?.moveColumnToStart : undefined
      // Older sources can omit the indexed field list. Never offer synthetic row keys.
      const top = (name === 'message' || additional) &&
        (!actions?.topValueFields?.size || actions.topValueFields.has(name))
        ? actions?.showTopValues : undefined
      const label = <span class="min-w-0 font-medium wrap-anywhere">{slots.default?.() ?? name}</span>
      if (!move && !top && !editable) return <span class="min-w-0 text-muted-foreground">{label}</span>

      const first = name === actions?.visibleColumns?.values().next().value
      const columnLabel = actions?.visibleColumns?.has(name) ? 'Move column to start' : 'Add to table'
      return (
        <DropdownMenu>
          <DropdownMenuTrigger
            aria-label={`Actions for ${name}`}
            class="group/field flex w-full min-w-0 cursor-pointer items-start justify-between gap-2 rounded-sm text-left text-muted-foreground hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring data-[state=open]:text-foreground"
          >
            {label}
            <ChevronDown aria-hidden="true" size={14}
              class="mt-0.5 shrink-0 opacity-50 group-hover/field:opacity-100 group-focus-visible/field:opacity-100 group-data-[state=open]/field:opacity-100" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start">
            {editable && (
              <>
                <DropdownMenuItem aria-label={`Add ${name} to query`}
                  whenClick={() => query.edit({ type: 'add', key: name, value: String(value) })}>
                  <Plus aria-hidden="true" /> Add to query
                </DropdownMenuItem>
                <DropdownMenuItem aria-label={`Exclude ${name} from query`}
                  whenClick={() => query.edit({ type: 'exclude', key: name, value: String(value) })}>
                  <Minus aria-hidden="true" /> Exclude from query
                </DropdownMenuItem>
                {href && (
                  <DropdownMenuItem asChild>
                    <a href={href} target="_blank" rel="noopener noreferrer" aria-label={`Search for ${name} in a new tab`}>
                      <ExternalLink aria-hidden="true" /> Search in new tab
                    </a>
                  </DropdownMenuItem>
                )}
                {(top || move) && <DropdownMenuSeparator />}
              </>
            )}
            {top && <DropdownMenuItem whenClick={() => top(name)}><ChartNoAxesColumn aria-hidden="true" /> Show top values</DropdownMenuItem>}
            {move && (
              <DropdownMenuItem disabled={first} whenClick={() => move(name)}>
                <Columns2 aria-hidden="true" /> {first ? 'Already first extra column' : columnLabel}
              </DropdownMenuItem>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      )
    }
  },
})
