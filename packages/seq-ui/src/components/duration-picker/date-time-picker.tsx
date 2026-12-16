import { prop } from "#seq-ui/lib/prop-types";
import { Button, Calendar, Popover, PopoverContent, PopoverTrigger, TimeField } from "#seq-ui-kit";
import { parseWallTime } from '#seq-ui/helpers/timezones'
import { formatInTimeZone } from "date-fns-tz";
import { CalendarIcon } from "lucide-vue-next";
import { computed, defineComponent, ref } from "vue";
import { cn } from "#seq-ui/lib/utils"

const props = {
  value: prop<Date>().optional(),
  timezone: prop<string>().required(),
  invalid: prop<boolean>().optional(),
  whenChange: prop<(value?: Date) => void>().required(),
}

export const DateTimePicker = defineComponent({
  name: 'DateTimePicker',
  props,
  setup(props) {
    const open = ref(false)
    const invalidTime = ref(false)

    const preview = computed(() => {
      if (!props.value) {
        return 'dd.mm.yyyy'
      }

      return formatInTimeZone(props.value, props.timezone, 'dd.MM.yyyy')
    })

    const time = computed(() => props.value ? formatInTimeZone(props.value, props.timezone, 'HH:mm:ss') : '')

    const whenOpenChange = (value: boolean) => {
      open.value = value
    }

    function setDateTime(date: Date, clock: string) {
      const day = formatInTimeZone(date, props.timezone, 'yyyy-MM-dd')
      const next = parseWallTime(day + 'T' + clock, props.timezone)
      invalidTime.value = !next
      props.whenChange(next)
    }

    const whenDateChange = (value?: Date | Date[]) => {
      const date = Array.isArray(value) ? value[0] : value
      if (date) setDateTime(date, time.value || '00:00:00')
      else props.whenChange(undefined)
      whenOpenChange(false)
    }

    const whenTimeChange = (value: string) => {
      setDateTime(props.value ?? new Date(), value || '00:00:00')
    }

    return () => (
      <div class="flex gap-[8px]">
        <Popover open={open.value} whenOpenChange={whenOpenChange}>
          <PopoverTrigger as-child>
            <Button
              variant="outline"
              class={cn(
                'w-[140px] font-normal',
                !props.value && 'text-muted-foreground',
                props.invalid && 'text-destructive',
              )}
            >
              <CalendarIcon class="mr-2 h-4 w-4" />
              {preview.value}
            </Button>
          </PopoverTrigger>
          <PopoverContent class="w-auto p-0">
            <Calendar
              locale="en-GB"
              value={props.value}
              timezone={props.timezone}
              whenValueChange={whenDateChange}
            />
          </PopoverContent>
        </Popover>
        {invalidTime.value && <span role="alert">Invalid time in {props.timezone}.</span>}
        <TimeField
          class={cn(
            'text-foreground hover:text-foreground',
            !props.value && 'text-muted-foreground',
            props.invalid && 'text-destructive'
          )}
          locale="en-GB"
          value={time.value}
          placeholder={'hh:mm:ss'}
          granularity="second"
          whenChange={whenTimeChange}
        />
      </div>
    )
  },
})
