import assert from 'node:assert/strict'
import { test } from 'node:test'
import { jiti } from './setup.mjs'

const { timezoneNameToObject, timezonesToOptions } = await jiti.import('#seq-ui/helpers/timezones')
const { configureSeqUi } = await jiti.import('#seq-ui/adapters')
const { useTimezoneStore } = await jiti.import('#seq-ui/stores/timezone')

test('short zone labels retain the exact offset and full search labels retain the IANA identifier', () => {
  const winter = new Date('2026-01-01T12:00:00Z')
  for (const [name, shortLabel, offset] of [
    ['Europe/Moscow', 'Moscow (UTC+03:00)', 'UTC+03:00'],
    ['America/New_York', 'New York (UTC-05:00)', 'UTC-05:00'],
    ['America/Argentina/Buenos_Aires', 'Buenos Aires (UTC-03:00)', 'UTC-03:00'],
    ['America/St_Johns', 'St Johns (UTC-03:30)', 'UTC-03:30'],
    ['Asia/Kathmandu', 'Kathmandu (UTC+05:45)', 'UTC+05:45'],
    ['UTC', 'UTC+00:00', 'UTC+00:00'],
  ]) {
    const [option] = timezonesToOptions([timezoneNameToObject(name, winter)])
    assert.deepEqual(option, { value: name, shortLabel, label: name + ' (' + offset + ')' })
  }
})

test('the picker keeps a saved zone outside the browser list and persists only the IANA name', t => {
  t.mock.method(Intl, 'supportedValuesOf', () => ['Europe/Moscow'])
  const storage = new Map([['timezone', 'Asia/Kolkata']])
  configureSeqUi({ storage })
  const store = useTimezoneStore()
  const selected = () => store.timezonesOptions.find(option => option.value === store.timezone.name)
  assert.equal(selected().shortLabel, 'Kolkata (UTC+05:30)')
  assert.equal(selected().label, 'Asia/Kolkata (UTC+05:30)')
  store.saveTimezone('Europe/Moscow')
  assert.equal(selected().shortLabel, 'Moscow (UTC+03:00)')
  assert.equal(storage.get('timezone'), 'Europe/Moscow')
})
