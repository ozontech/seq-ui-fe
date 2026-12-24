import { prop } from "#seq-ui/lib/prop-types";
import { computed, defineComponent, ref } from "vue";
import type { Duration } from '#seq-ui/types/duration'
import type { Timezone } from "#seq-ui/types/timezone";
import { Button, Popover, PopoverContent, PopoverTrigger } from "#seq-ui-kit";
import { ChevronLeft, ChevronRight } from "lucide-vue-next";
import { useTimezoneStore } from "#seq-ui/stores/timezone";
import { DurationPickerTrigger } from "./duration-picker-trigger";
import { durationToAbsolute } from "#seq-ui/helpers/duration";
import { DurationPickerContent } from "./duration-picker-content";

const props = {
  from: prop<Duration>().required(),
  to: prop<Duration>().required(),
  timezone: prop<Timezone>().optional(),
  whenChange: prop<(from: Duration, to: Duration) => void>().required(),
}

export const DurationPicker = defineComponent({
  name: 'DurationPicker',
  props,
  setup(props) {
    const timezoneStore = useTimezoneStore()

    const open = ref(false)

    const whenOpenChange = (state: boolean) => {
      open.value = state
    }

    const timezone = computed(() => {
      return props.timezone ?? timezoneStore.timezone
    })

    const whenStepClick = (type: 'left' | 'right') => () => {
      const interval = durationToAbsolute(props.from, props.to)
      const timeOffset = Math.abs(interval.from.getTime() - interval.to.getTime()) / 2
      const multiplier = type === 'left' ? -1 : 1

      const from = { date: new Date(interval.from.getTime() + multiplier * timeOffset) }
      const to = { date: new Date(interval.to.getTime() + multiplier * timeOffset) }

      props.whenChange(from, to)
    }

    return () => (
      <div class="flex min-w-0 gap-[2px]">
        <Button
          aria-label="Move interval earlier"
          class="h-auto rounded-l-md rounded-r-none"
          variant="outline"
          whenClick={whenStepClick('left')}
        >
          <ChevronLeft />
        </Button>

        <Popover open={open.value} whenOpenChange={whenOpenChange}>
          <PopoverTrigger as-child>
            <DurationPickerTrigger
              from={props.from}
              to={props.to}
              timezone={timezone.value}
            />
          </PopoverTrigger>
          <PopoverContent class="w-[710px] max-w-[calc(100vw-1rem)] max-h-[var(--reka-popover-content-available-height,85vh)] overflow-auto p-0">
            <DurationPickerContent
              from={props.from}
              to={props.to}
              timezone={timezone.value}
              whenChange={props.whenChange}
              whenClose={() => whenOpenChange(false)}
            />
          </PopoverContent>
        </Popover>

        <Button
          aria-label="Move interval later"
          class="h-auto rounded-l-none rounded-r-md"
          variant="outline"
          whenClick={whenStepClick('right')}
        >
          <ChevronRight />
        </Button>
      </div>
    )
  }
})
