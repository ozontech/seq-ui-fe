import { defineComponent, type ExtractPublicPropTypes } from 'vue'
import { ProgressIndicator, ProgressRoot } from 'reka-ui'
import { prop } from '#seq-ui/lib/prop-types'
import styles from './progress.module.css'

const props = {
  label: prop<string>().required(),
  value: prop<number | null>().optional(),
  max: prop<number>().optional(100),
}

export type ProgressProps = ExtractPublicPropTypes<typeof props>

export const Progress = defineComponent({
  name: 'BaseProgress',
  props,
  setup(props) {
    return () => {
      const max = Number.isFinite(props.max) && props.max > 0 ? props.max : null
      const value = props.value
      const current = max !== null && value != null && Number.isFinite(value)
        ? Math.min(max, Math.max(0, value))
        : null

      return (
        <ProgressRoot
          data-slot="progress"
          class="h-2 w-full overflow-hidden rounded-full bg-primary/15"
          modelValue={current}
          max={max ?? 100}
          getValueLabel={() => props.label}
        >
          <ProgressIndicator
            class={['h-full rounded-full bg-primary', current === null && styles.indeterminate]}
            style={current !== null && max !== null ? { width: `${current / max * 100}%` } : undefined}
          />
        </ProgressRoot>
      )
    }
  },
})
