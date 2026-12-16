import { computed, defineComponent } from 'vue'
import { prop } from '#seq-ui/lib/prop-types'

import type { Log } from '#seq-ui/types/messages'
import { decorators } from '#seq-ui/components/log-field/decorators'
import { jsonField } from '#seq-ui/components/log-field/structured-value'
import { JsonPreview, linkedText } from '#seq-ui/components/log-field/json-preview'
import { useTimezoneStore } from '#seq-ui/stores/timezone'
import { formatLogTime } from '#seq-ui/helpers/timezones'

/** Значение поля лога. Слот: хост может заменить, например, чтобы trace_id стал ссылкой в его трейсинг */
export default defineComponent({
	name: 'LogFieldValue',
	props: {
		name: prop<keyof Log>().required(),
		log: prop<Log>().required(),
	},
	setup(props) {
		const zone = useTimezoneStore()
		const fieldValue = computed(() => props.log[props.name])
		const tree = computed(() => typeof fieldValue.value === 'string' ? jsonField(fieldValue.value) : undefined)

		return () => {
			if (Object.hasOwn(decorators, props.name)) {
				return decorators[props.name](props.log)
			}

			const value = fieldValue.value
			if (props.name === 'timestamp' && typeof value === 'string') {
				return <time datetime={value} title={value}>{formatLogTime(value, zone.timezone.name)}</time>
			}
			if (tree.value) return <JsonPreview key={String(value)} root label={String(props.name)} node={tree.value} />
			if (typeof value === 'string') return <div class="wrap-anywhere">{linkedText(value)}</div>
			return <div>{value === null || typeof value === 'boolean' ? String(value) : value}</div>
		}
	},
})
