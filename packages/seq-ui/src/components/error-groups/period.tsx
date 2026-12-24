import { defineComponent, ref, watch } from 'vue'
import { formatInTimeZone } from 'date-fns-tz'
import { parseWallTime } from '#seq-ui/helpers/timezones'
import { useTimezoneStore } from '#seq-ui/stores/timezone'
import { Button, Input, Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '#seq-ui-kit'
import { prop } from '#seq-ui/lib/prop-types'
import { MIN_PERIOD_MS, PERIOD_ERROR, periodRequest, periods, type ErrorPeriodValue } from '#seq-ui/composables/error-groups/period'

export const ErrorPeriod = defineComponent({
  name: 'ErrorPeriod',
  props: {
    value: prop<ErrorPeriodValue>().required(),
    whenChange: prop<(value: ErrorPeriodValue) => void>().required(),
  },
  setup(props) {
    const zone = useTimezoneStore()
    const custom = ref(false)
    const start = ref('')
    const end = ref('')
    const localDate = (time: string) => formatInTimeZone(time, zone.timezone.name, "yyyy-MM-dd'T'HH:mm:ss.SSS")

    watch([() => JSON.stringify(props.value), () => zone.timezone.name], () => {
      const value = props.value
      custom.value = 'from' in value
      if ('from' in value) {
        start.value = localDate(value.from)
        end.value = localDate(value.to)
      }
    }, { immediate: true })

    return () => {
      const selected = !custom.value && 'duration' in props.value ? props.value.duration : 'custom'
      const from = parseWallTime(start.value, zone.timezone.name)
      const to = parseWallTime(end.value, zone.timezone.name)
      const valid = from && to && to.getTime() - from.getTime() >= MIN_PERIOD_MS
      const label = zone.timezone.name === Intl.DateTimeFormat().resolvedOptions().timeZone ? 'local' : zone.timezone.name
      return (
        <div class="flex flex-wrap items-end gap-2">
          <div class="grid gap-1 text-sm">
            Period
            <Select value={selected} whenValueChange={v => {
              if (typeof v !== 'string') return
              custom.value = v === 'custom'
              if (!custom.value) props.whenChange({ duration: v })
            }}>
              <SelectTrigger aria-label="Period"><SelectValue /></SelectTrigger>
              <SelectContent>
                {periods.map(([id, label]) => <SelectItem key={id} value={id}>{label}</SelectItem>)}
                {selected !== 'custom' && !periods.some(([id]) => id === selected) &&
                  <SelectItem value={selected}>Last {selected}</SelectItem>}
                <SelectItem value="custom">Custom range</SelectItem>
              </SelectContent>
            </Select>
          </div>
          {custom.value && <>
            <label class="grid gap-1 text-sm">From ({label})
              <Input type="datetime-local" value={start.value} whenChange={v => { start.value = v }} {...{ step: '0.001' }} />
            </label>
            <label class="grid gap-1 text-sm">To ({label})
              <Input type="datetime-local" value={end.value} whenChange={v => { end.value = v }} {...{ step: '0.001' }} />
            </label>
            <Button {...{ type: 'button' }} variant="outline" disabled={!valid}
              whenClick={() => valid && props.whenChange({ from: from.toISOString(), to: to.toISOString() })}>
              Apply range
            </Button>
            {start.value && end.value && !valid && (
              <span role="alert">{from && to && from <= to ? PERIOD_ERROR : 'End must follow start.'}</span>
            )}
          </>}
          {!custom.value && periodRequest(props.value) === null && <span role="alert">{PERIOD_ERROR}</span>}
        </div>
      )
    }
  },
})
