import { h } from 'vue'
import DefaultControls from '#seq-ui/slots/SearchControls'
import type { SearchControlsProps } from '#seq-ui-slots'

// The host can decorate the default slot and submit a value different from the draft.
export default (props: SearchControlsProps) => h('div', [
  h(DefaultControls, props),
  h('button', { onClick: () => props.whenSubmit('from-host') }, 'Run preset'),
])
