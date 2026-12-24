import { durationToMessage } from "#seq-ui/helpers/duration-locale";
import { prop } from "#seq-ui/lib/prop-types";
import type { Duration } from "#seq-ui/types/duration";
import type { Timezone } from "#seq-ui/types/timezone";
import { Button } from "#seq-ui-kit";
import { formatInTimeZone } from "date-fns-tz";
import { defineComponent } from "vue";

const props = {
  from: prop<Duration>().required(),
  to: prop<Duration>().required(),
  timezone: prop<Timezone>().required(),
}

export const DurationPickerTrigger = defineComponent({
  name: 'DurationPickerTrigger',
  props,
  setup(props) {
    const renderAbsolute = (value: Date) => {
      const [date, time] = formatInTimeZone(value, props.timezone.name, 'dd.MM.yyyy HH:mm:ss').split(' ')
      const instant = value.toISOString()
      return (
        <time datetime={instant} title={instant} class="max-sm:block">
          <span class="text-base">{date}</span>{' '}
          <span class="text-base text-muted-foreground">{time}</span>
        </time>
      )
    }

    const renderDate = (duration: Duration, relativePair = false) => {
      const message = durationToMessage(duration)
      if (!message) {
        return renderAbsolute(duration.date!)
      }

      const [last, amount, unit] = message
      if (relativePair) return <span class="text-base">{amount || '1'} {unit} ago</span>
      return (
        <>
          <span class="text-base text-muted-foreground">{last}</span>{' '}
          <span class="text-base">{amount} {unit}</span>
        </>
      )
    }

    const durationNotEmpty = (value?: Duration): value is Duration => {
      return Boolean(value && (value.date || durationToMessage(value)))
    }

    const renderInterval = () => (
      <span>
        {durationNotEmpty(props.from) && renderDate(props.from, durationNotEmpty(props.to))}
        {durationNotEmpty(props.to) && (
          <>
            <span class={['text-base text-muted-foreground', props.from.date && 'max-sm:sr-only']}> - </span>
            {renderDate(props.to, true)}
          </>
        )}
      </span>
    )

    return () => (
      <Button class="h-auto min-h-9 min-w-0 shrink rounded-none py-1 whitespace-normal max-sm:px-2" variant="outline">
        {renderInterval}
      </Button>
    )
  }
})
