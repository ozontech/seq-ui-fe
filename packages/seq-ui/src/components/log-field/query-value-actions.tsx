import { ExternalLink, Minus, Plus } from 'lucide-vue-next'
import { defineComponent } from 'vue'
import { Button } from '#seq-ui-kit'
import { prop } from '#seq-ui/lib/prop-types'
import type { EditToQueryOptions } from '#seq-ui/types/input'
import { canQueryField } from './query'

export const QueryValueActions = defineComponent({
  name: 'QueryValueActions',
  props: {
    field: prop<string>().required(),
    value: prop<unknown>().optional(),
    fields: prop<ReadonlySet<string>>().optional(),
    whenEditQuery: prop<(edit: EditToQueryOptions) => void>().optional(),
    searchHref: prop<(key: string, value: string) => string | undefined>().optional(),
  },
  setup(props) {
    return () => {
      const { field: key, value, fields, whenEditQuery } = props
      if (!whenEditQuery || !canQueryField(fields, key, value)) return
      const href = props.searchHref?.(key, String(value))
      const label = `Search for ${key} in a new tab`

      const action = (type: EditToQueryOptions['type'], label: string) => (
        <Button
          {...{ type: 'button', title: label }}
          aria-label={label}
          variant="ghost"
          size="icon"
          class="size-6 text-muted-foreground"
          whenClick={() => whenEditQuery({ type, key, value: String(value) })}
        >
          {type === 'add' ? <Plus aria-hidden="true" /> : <Minus aria-hidden="true" />}
        </Button>
      )

      return (
        <span class="inline-flex shrink-0">
          {action('add', `Add ${key} to query`)}
          {action('exclude', `Exclude ${key} from query`)}
          {href && (
            <a href={href} target="_blank" rel="noopener noreferrer" aria-label={label} title={label}
              class="inline-flex size-6 items-center justify-center rounded-md text-muted-foreground hover:bg-accent">
              <ExternalLink aria-hidden="true" size={14} />
            </a>
          )}
        </span>
      )
    }
  },
})
