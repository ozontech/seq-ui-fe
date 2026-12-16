import { defineComponent } from 'vue'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '#seq-ui-kit'
import { prop } from '#seq-ui/lib/prop-types'

export const ErrorOrder = defineComponent({
  name: 'ErrorOrder',
  props: {
    value: prop<string>().required(),
    whenChange: prop<(value: string) => void>().required(),
  },
  setup(props) {
    return () => (
      <div class="grid gap-1 text-sm">
        Sort by
        <Select value={props.value} whenValueChange={v => { if (typeof v === 'string') props.whenChange(v) }}>
          <SelectTrigger aria-label="Sort by"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="frequent">Most frequent</SelectItem>
            <SelectItem value="latest">Last seen</SelectItem>
            <SelectItem value="oldest">First seen</SelectItem>
          </SelectContent>
        </Select>
      </div>
    )
  },
})
