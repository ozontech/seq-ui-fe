import { ref } from 'vue'
import { defineStore } from 'pinia'

import { timezoneNameToObject, timezonesToOptions } from '#seq-ui/helpers/timezones'
import { useSeqUi } from '#seq-ui/adapters'

const defaultTimezone = () => timezoneNameToObject(Intl?.DateTimeFormat?.().resolvedOptions().timeZone || 'Europe/Moscow')
const LS_TIMEZONE_KEY = 'timezone'

export const useTimezoneStore = defineStore('seq-ui/timezone', () => {
	const fetchTimezoneLists = () => {
		const date = new Date()
		const intlTimezones = Intl.supportedValuesOf('timeZone') || ['Europe/Moscow']
		const timezones: string[] = [...new Set([...intlTimezones, 'UTC'])]
		const timezoneObjects = timezones.map((name) => timezoneNameToObject(name, date))
		const options = timezonesToOptions(timezoneObjects)

		return options
	}

	const lsTZValue = useSeqUi().storage.get(LS_TIMEZONE_KEY)

	const timezone = ref(lsTZValue ? timezoneNameToObject(lsTZValue) : defaultTimezone())
	const timezonesOptions = ref(fetchTimezoneLists())

	const saveTimezone = (name: string) => {
		const tz = timezoneNameToObject(name)
		timezone.value = tz
    // todo: maybe mutate histogram here ?
		useSeqUi().storage.set(LS_TIMEZONE_KEY, timezone.value.name)
	}

	return {
		fetchTimezoneLists,
		timezone,
		timezonesOptions,
		saveTimezone,
	}
})
