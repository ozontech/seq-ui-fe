import { toZonedTime, fromZonedTime, formatInTimeZone } from 'date-fns-tz'

export const utcToZonedTime = (date: Date | string | number, timezone: string) => {
	return toZonedTime(date, timezone)
}

export const zonedTimeToUtc = (date: Date | string | number, timezone: string) => {
	return fromZonedTime(date, timezone)
}

/** Форматирует дату в часовом поясе: доступно хостам без собственной зависимости от date-fns-tz */
export const formatInTimezone = (date: Date | string | number, pattern: string, timezone: string) => {
	return formatInTimeZone(date, timezone, pattern)
}
