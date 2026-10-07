import { computed, defineComponent } from 'vue'
import { prop } from '#seq-ui/lib/prop-types'

import type { Log } from '#seq-ui/types/messages'
import { decorators } from '#seq-ui/components/log-field/decorators'

/** Значение поля лога. Слот: хост может заменить, например, чтобы trace_id стал ссылкой в его трейсинг */
export default defineComponent({
	name: 'LogFieldValue',
	props: {
		name: prop<keyof Log>().required(),
		log: prop<Log>().required(),
	},
	setup(props) {
		const fieldValue = computed(() => props.log[props.name])

		return () => {
			if (decorators[props.name]) {
				return decorators[props.name](props.log)
			}

			return <div>{ fieldValue.value }</div>
		}
	},
})
