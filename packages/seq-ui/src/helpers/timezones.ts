import { formatInTimeZone, fromZonedTime } from 'date-fns-tz'

import type { Timezone } from '#seq-ui/types/timezone'

export function formatLogTime(value: string, zone: string) {
	const millis = Date.parse(value)
	if (!Number.isFinite(millis)) return value
	// Date holds milliseconds. The remaining fractional digits are unchanged
	// by the time zone conversion and distinguish events within that millisecond.
	const tail = /\.(?:\d{3})(\d+)(?:Z|[+-]\d\d:?\d\d)?$/i.exec(value)?.[1] ?? ''
	return formatInTimeZone(millis, zone, 'yyyy-MM-dd HH:mm:ss.SSS') + tail
}

export const timezoneToText = ({ name, timezone }: Timezone) => `${name} (${timezone})`

export const timezonesToOptions = (timezones: Timezone[]) => {
	return timezones.map((tz) => {
		const city = tz.name.slice(tz.name.lastIndexOf('/') + 1).replaceAll('_', ' ')
		return {
			label: timezoneToText(tz),
			shortLabel: city === 'UTC' ? tz.timezone : timezoneToText({ ...tz, name: city }),
			value: tz.name,
		}
	})
}

export const timezoneNameToObject = (name: string, date?: Date) => ({
	name,
	timezone: 'UTC' + formatInTimeZone(date || new Date(), name, 'xxx'),
})

// Reject non-existent wall times during a daylight-saving transition.
export function parseWallTime(value: string, zone: string) {
	const wall = /T\d\d:\d\d$/.test(value) ? value + ':00' : value
	const date = fromZonedTime(wall, zone)
	if (!Number.isFinite(date.getTime())) return
	const [whole, fraction = ''] = wall.split('.')
	if (formatInTimeZone(date, zone, "yyyy-MM-dd'T'HH:mm:ss.SSS") === whole + '.' + fraction.padEnd(3, '0')) return date
}
