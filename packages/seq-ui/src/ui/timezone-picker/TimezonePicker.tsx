import { computed, defineComponent, ref, useId, watch, type ExtractPublicPropTypes } from 'vue'
import { Check, Globe } from 'lucide-vue-next'
import {
  ListboxContent,
  ListboxFilter,
  ListboxItem,
  ListboxRoot,
  ListboxVirtualizer,
  PopoverContent,
  PopoverPortal,
  PopoverRoot,
  PopoverTrigger,
} from 'reka-ui'
import { prop } from '#seq-ui/lib/prop-types'
import { buttonVariants } from '../button'

const props = {
  value: prop<string>().required(),
  options: prop<readonly { label: string; shortLabel?: string; value: string }[]>().required(),
  whenChange: prop<(value: string) => void>().required(),
  disabled: Boolean,
}

export type TimezonePickerProps = ExtractPublicPropTypes<typeof props>

// Accept "New York" for New_York, and +5:30 or GMT+0530 for UTC+05:30.
const normalize = (text: string) => text.toLowerCase()
  .replace(/[_\s:]/g, '')
  .replace(/−/g, '-')
  .replace(/gmt/g, 'utc')
  .replace(/([+-])0(?=\d)/g, '$1')

export const TimezonePicker = defineComponent({
  name: 'TimezonePicker',
  props,
  setup(props) {
    const listId = useId()
    const open = ref(false)
    const query = ref('')
    const optionsByValue = computed(() => new Map(props.options.map(option => [option.value, option])))
    const selected = computed(() => optionsByValue.value.get(props.value))
    const matches = computed(() => {
      const filter = normalize(query.value)
      return props.options
        .filter(({ label, value }) => !filter || normalize(value).includes(filter) || normalize(label).includes(filter))
        .map(option => option.value)
    })

    function setOpen(value: boolean) {
      open.value = value && !props.disabled
      if (!open.value) query.value = ''
    }

    watch(() => props.disabled, disabled => {
      if (disabled) setOpen(false)
    })

    function select(zone: string) {
      setOpen(false)
      if (!props.disabled && zone !== props.value) props.whenChange(zone)
    }

    return () => (
      <PopoverRoot open={open.value} onUpdate:open={setOpen}>
        <PopoverTrigger asChild>
          <button
            type="button"
            aria-label="Time zone"
            title={selected.value?.label ?? props.value}
            disabled={props.disabled}
            class={buttonVariants({ variant: 'outline', size: 'sm', class: 'cursor-pointer' })}
          >
            <Globe aria-hidden="true" size={16} />
            {selected.value?.shortLabel ?? selected.value?.label ?? props.value}
          </button>
        </PopoverTrigger>
        <PopoverPortal>
          <PopoverContent
            align="end"
            sideOffset={4}
            collisionPadding={8}
            class="z-50 box-border w-80 max-w-[calc(100vw-1rem)] rounded-md border border-border bg-popover p-1 text-sm text-popover-foreground shadow-md"
          >
            <ListboxRoot modelValue={props.value} highlightOnHover>
              <ListboxFilter
                asChild
                modelValue={query.value}
                onUpdate:modelValue={value => { query.value = value }}
              >
                <input
                  role="combobox"
                  aria-label="Search time zones"
                  aria-expanded="true"
                  aria-controls={listId}
                  aria-autocomplete="list"
                  autocomplete="off"
                  placeholder="Search by city or UTC offset"
                  class="box-border h-9 w-full rounded border border-input bg-background px-2 text-foreground placeholder:text-muted-foreground focus-visible:outline-2 focus-visible:outline-ring"
                />
              </ListboxFilter>
              <ListboxContent asChild>
                <div id={listId} aria-label="Time zones" class="mt-1 max-h-60 overflow-auto">
                  {matches.value.length > 0 && (
                    <ListboxVirtualizer options={matches.value} estimateSize={32}>
                      {({ option }: { option: string }) => (
                        <ListboxItem
                          value={option}
                          class="box-border flex h-8 w-full cursor-pointer items-center justify-between gap-2 rounded px-2 data-highlighted:bg-accent data-highlighted:text-accent-foreground"
                          onSelect={event => {
                            event.preventDefault()
                            select(option)
                          }}
                        >
                          <span class="truncate">{optionsByValue.value.get(option)?.label}</span>
                          {option === props.value && <Check size={16} aria-hidden="true" class="shrink-0" />}
                        </ListboxItem>
                      )}
                    </ListboxVirtualizer>
                  )}
                </div>
              </ListboxContent>
              {!matches.value.length && <div role="status" class="p-2 text-muted-foreground">No time zones found</div>}
            </ListboxRoot>
          </PopoverContent>
        </PopoverPortal>
      </PopoverRoot>
    )
  },
})
