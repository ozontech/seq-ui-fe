import { Minus, Plus } from 'lucide-vue-next'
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
    whenEditQuery: prop<(edit: EditToQueryOptions) => void>().optional(),
  },
  setup(props) {
    return () => {
      const { field: key, value, whenEditQuery } = props
      if (!whenEditQuery || !canQueryField(undefined, key, value)) return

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
        </span>
      )
    }
  },
})
