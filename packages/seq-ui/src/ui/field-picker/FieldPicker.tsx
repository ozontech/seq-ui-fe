import { computed, defineComponent, ref, useId, type ExtractPublicPropTypes } from 'vue'
import { X } from 'lucide-vue-next'
import {
  ComboboxAnchor,
  ComboboxContent,
  ComboboxInput,
  ComboboxItem,
  ComboboxRoot,
  ComboboxVirtualizer,
} from 'reka-ui'
import { prop } from '#seq-ui/lib/prop-types'

const props = {
  label: prop<string>().required(),
  modelValue: prop<string[]>().required(),
  options: prop<string[]>().required(),
  disabled: Boolean,
  whenChange: prop<(value: string[]) => void>().required(),
}

export type FieldPickerProps = ExtractPublicPropTypes<typeof props>

export const FieldPicker = defineComponent({
  name: 'FieldPicker',
  props,
  setup(props) {
    const id = useId()
    const input = ref<HTMLInputElement>()
    const search = ref('')
    const open = ref(false)
    const selected = computed(() => new Set(props.modelValue))
    const fields = computed(() => new Set(props.options.filter(field => field.trim())))
    const choices = computed(() => {
      const text = search.value.trim()
      if (selected.value.has(text)) return []
      const query = text.toLowerCase()
      // Suggestions ignore case, but field names are case-sensitive. Enter
      // should add the exact input even when it is a prefix of another name.
      const list = text ? [text] : []
      for (const field of fields.value) {
        if (field !== text && !selected.value.has(field) && field.toLowerCase().includes(query)) {
          list.push(field)
        }
      }
      return list
    })

    function add(field: string) {
      if (props.disabled || selected.value.has(field)) return
      props.whenChange([...selected.value, field])
      search.value = ''
      open.value = false
    }

    // Reka handles Enter on a highlighted item. Never submit the parent form
    // if the list is empty or the virtualizer hasn't mounted the first item yet.
    function handleKeydown(event: KeyboardEvent) {
      if (event.target !== input.value || event.key !== 'Enter' || event.isComposing || event.defaultPrevented) return
      event.preventDefault()
      event.stopPropagation()
      if (open.value && choices.value.length) add(choices.value[0])
    }

    function remove(field: string) {
      props.whenChange(props.modelValue.filter(name => name !== field))
      input.value?.focus()
    }

    return () => (
      <div data-slot="field-picker" class="grid min-w-0 gap-2 text-sm" onKeydown={handleKeydown}>
        <label for={id} class="font-medium">{props.label}</label>
        {selected.value.size > 0 && (
          <div class="flex max-h-24 flex-wrap gap-1 overflow-auto">
            {[...selected.value].map(field => (
              <button
                key={field}
                type="button"
                aria-label={`Remove ${field}`}
                disabled={props.disabled}
                class="inline-flex max-w-full cursor-pointer items-center gap-1 rounded bg-secondary px-2 py-1 text-xs text-secondary-foreground hover:bg-accent focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-50"
                onClick={() => remove(field)}
              >
                <span class="truncate">{field}</span>
                <X size={14} aria-hidden="true" class="shrink-0" />
              </button>
            ))}
          </div>
        )}
        <ComboboxRoot
          multiple
          ignoreFilter
          openOnClick
          disabled={props.disabled}
          open={open.value && !props.disabled}
          onUpdate:open={value => { open.value = value }}
          modelValue={props.modelValue}
        >
          <ComboboxAnchor>
            <ComboboxInput
              asChild
              modelValue={search.value}
              onUpdate:modelValue={value => { search.value = value }}
            >
              <input
                id={id}
                ref={input}
                placeholder="Search or add a field"
                class="box-border h-9 w-full rounded-md border border-input bg-background px-3 text-foreground placeholder:text-muted-foreground focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-50"
              />
            </ComboboxInput>
          </ComboboxAnchor>
          <ComboboxContent
            position="popper"
            sideOffset={4}
            class="z-50 w-(--reka-combobox-trigger-width) rounded-md border border-border bg-popover text-sm text-popover-foreground shadow-md"
          >
            {choices.value.length ? (
              <div class="max-h-48 overflow-auto">
                <ComboboxVirtualizer options={choices.value} estimateSize={32}>
                  {({ option }: { option: string }) => (
                    <ComboboxItem
                      value={option}
                      class="box-border h-8 w-full cursor-pointer truncate px-3 leading-8 data-highlighted:bg-accent data-highlighted:text-accent-foreground"
                      onSelect={event => {
                        event.preventDefault()
                        add(option)
                      }}
                    >
                      {fields.value.has(option) ? option : `Add “${option}”`}
                    </ComboboxItem>
                  )}
                </ComboboxVirtualizer>
              </div>
            ) : (
              <span role="status" class="p-2 text-muted-foreground">
                {search.value.trim() ? 'Already selected' : 'Type a field name'}
              </span>
            )}
          </ComboboxContent>
        </ComboboxRoot>
      </div>
    )
  },
})
