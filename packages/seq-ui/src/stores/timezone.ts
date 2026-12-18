import { ref, computed } from 'vue'
import { defineStore } from 'pinia'

import { timezoneNameToObject, timezonesToOptions } from '#seq-ui/helpers/timezones'
import { useSeqUi } from '#seq-ui/adapters'

const defaultTimezone = () => Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'

function readTimezone(name: string | null) {
	if (name) {
		try {
			return timezoneNameToObject(name)
		} catch {
			// A persisted IANA identifier may be unsupported on this device.
		}
	}
	return timezoneNameToObject(defaultTimezone())
}
const LS_TIMEZONE_KEY = 'timezone'

export const useTimezoneStore = defineStore('seq-ui/timezone', () => {
	const fetchTimezoneLists = () => {
		const date = new Date()
		const intlTimezones = Intl.supportedValuesOf?.('timeZone') ?? []
		const timezones: string[] = [...new Set([...intlTimezones, defaultTimezone(), 'UTC'])]
		const timezoneObjects = timezones.map((name) => timezoneNameToObject(name, date))
		const options = timezonesToOptions(timezoneObjects)

		return options
	}

	const lsTZValue = useSeqUi().storage.get(LS_TIMEZONE_KEY)

	const timezone = ref(readTimezone(lsTZValue))
	const available = computed(fetchTimezoneLists)
	const timezonesOptions = computed(() => {
		// A valid persisted alias may be absent from Intl's canonical zone list.
		const selected = timezone.value
		if (available.value.some(option => option.value === selected.name)) return available.value
		return [...available.value, ...timezonesToOptions([selected])]
	})

	const saveTimezone = (name: string) => {
		const tz = timezoneNameToObject(name)
		timezone.value = tz
		useSeqUi().storage.set(LS_TIMEZONE_KEY, timezone.value.name)
	}

	return {
		fetchTimezoneLists,
		timezone,
		timezonesOptions,
		saveTimezone,
	}
})
