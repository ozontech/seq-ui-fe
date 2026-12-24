import { defineComponent, type ExtractPublicPropTypes } from 'vue'
import { prop } from '#seq-ui/lib/prop-types'

const tones = {
  neutral: 'bg-secondary text-secondary-foreground',
  info: 'bg-sky-50 text-sky-800 dark:bg-sky-950 dark:text-sky-200',
  success: 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200',
  warning: 'bg-amber-50 text-amber-900 dark:bg-amber-950 dark:text-amber-200',
  danger: 'bg-red-50 text-red-800 dark:bg-red-950 dark:text-red-200',
}

const props = {
  label: prop<string>().required(),
  tone: prop<keyof typeof tones>().required(),
}

export type StatusBadgeProps = ExtractPublicPropTypes<typeof props>

export const StatusBadge = defineComponent({
  name: 'StatusBadge',
  props,
  setup(props) {
    return () => (
      <span
        data-slot="status-badge"
        data-tone={props.tone}
        class={['inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-medium wrap-anywhere', tones[props.tone]]}
      >
        <span aria-hidden="true" class="size-1.5 shrink-0 rounded-full bg-current" />
        {props.label}
      </span>
    )
  },
})
