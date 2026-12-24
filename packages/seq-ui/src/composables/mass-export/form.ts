import { parseWallTime } from '#seq-ui/helpers/timezones'
import { formatInTimezone } from '#seq-ui/helpers/date-fns-tz'
import { durationToSeconds } from '#seq-ui/helpers/duration'
import type { StartExport } from '#seq-ui/api/services/mass-export'

const wallTime = "yyyy-MM-dd'T'HH:mm:ss"
export const exportUnits = ['seconds', 'minutes', 'hours', 'days', 'weeks'] as const

export type ExportForm = {
  name: string
  query: string
  zone: string
  from: string
  to: string
  relative: boolean
  amount: string
  unit: typeof exportUnits[number]
}

export function newExport(zone: string, now = Date.now()): ExportForm {
  return {
    name: '', query: '', zone,
    relative: true, amount: '5', unit: 'minutes',
    from: formatInTimezone(now - 300_000, wallTime, zone),
    to: formatInTimezone(now, wallTime, zone),
  }
}

function boundary(value: string, zone: string) {
  if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d(:\d\d)?$/.test(value)) return
  return parseWallTime(value, zone)
}

export function validateExport(form: ExportForm, now = Date.now()): { error: string; body?: undefined } | { error?: undefined; body: StartExport } {
  const name = form.name.trim()
  const query = form.query.trim()
  const zone = form.zone.trim()
  if (!name) return { error: 'Enter an export name.' }
  // The server embeds the name in both the session ID and the result path.
  if (/[#/?\\]/.test(name)) return { error: 'Remove #, ?, and slashes from the export name.' }
  if (!query) return { error: 'Enter a query.' }
  if (form.relative) {
    const duration = durationToSeconds({ [form.unit]: Number(form.amount) }) * 1000
    const from = new Date(now - duration)
    if (!/^[1-9]\d*$/.test(form.amount) || !Number.isSafeInteger(duration) || !(duration > 0 && from.getUTCFullYear() >= 1)) {
      return { error: 'Enter a valid whole number greater than zero.' }
    }
    return { body: { name, query, from: from.toISOString(), to: new Date(now).toISOString() } }
  }
  if (!zone) return { error: 'Choose a time zone.' }
  try {
    new Intl.DateTimeFormat('en', { timeZone: zone })
    const from = boundary(form.from, zone)
    const to = boundary(form.to, zone)
    if (!from || !to) return { error: 'Enter valid dates and times in the selected time zone.' }
    if (from >= to) return { error: 'End must follow start.' }
    return { body: { name, query, from: from.toISOString(), to: to.toISOString() } }
  } catch {
    return { error: 'Choose a valid time zone.' }
  }
}
