import { expect, test, type Page } from '@playwright/test'

const id = 'evt/1+x=?#% номер'
const event = {
  time: '2026-01-01T10:00:00.123456789Z',
  data: { id: 'application-id', message: 'Linked event' },
}
const copy = (page: Page) => page.getByRole('button', { name: 'Copy permalink' })
const read = (page: Page) => page.evaluate(() => navigator.clipboard.readText())

test.beforeEach(async ({ context }) => {
  await context.route('**/fixture-api/seqapi/v1/**', route => {
    const endpoint = new URL(route.request().url()).pathname.split('/').pop()
    switch (endpoint) {
      case 'fields':
      case 'pinned': return route.fulfill({ json: { fields: [] } })
      case 'limits': return route.fulfill({ json: { maxSearchLimit: 100 } })
      case 'search': return route.fulfill({ json: { events: [{ ...event, id }] } })
      // The GET only returns the payload. The identity comes from its URL.
      case encodeURIComponent(id): return route.fulfill({ json: { event } })
      default: return route.fulfill({ status: 404 })
    }
  })
})

test('the copied permalink, new tab and reloaded card share one source and opaque ID', async ({ context, page }) => {
  await context.addInitScript(() => {
    let text = ''
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: async (value: string) => { text = value }, readText: async () => text },
    })
  })
  await page.goto('/seq?q=private&env=qa&columns=level#local')
  await page.getByText(event.data.message, { exact: true }).click()
  await copy(page).click()
  const url = new URL(await read(page))
  expect(url.origin).toBe(new URL(page.url()).origin)
  expect(decodeURIComponent(url.pathname)).toBe('/seq/logs/' + id)
  expect(url.search).toBe('?env=qa')
  expect(url.hash).toBe('')

  const link = page.getByRole('link', { name: 'Open in new tab' })
  await expect(link).toHaveAttribute('href', url.href)
  const popup = page.waitForEvent('popup')
  await link.click()
  const card = await popup
  await card.bringToFront()
  await expect(card).toHaveURL(url.href)
  await expect(card.getByText(event.data.message, { exact: true })).toBeVisible()
  await copy(card).click()
  expect(await read(card)).toBe(url.href)
  await card.getByRole('button', { name: 'Copy JSON' }).click()
  expect(JSON.parse(await read(card))).toEqual({ ...event.data, timestamp: event.time, _id: id })

  await card.reload()
  await expect(card.getByText(event.data.message, { exact: true })).toBeVisible()
  expect(await read(card)).toBe('')
  await copy(card).press('Enter')
  expect(await read(card)).toBe(url.href)
})

test('a row with only an application ID still expands without offering unusable links', async ({ page }) => {
  await page.route('**/seqapi/v1/search', route => route.fulfill({ json: { events: [event] } }))
  await page.goto('/seq?q=logs')
  await page.getByText(event.data.message, { exact: true }).click()
  await expect(page.getByRole('button', { name: 'Copy JSON' })).toBeVisible()
  await expect(page.getByText('Open in new tab')).toHaveCount(0)
  await expect(copy(page)).toHaveCount(0)
})

test('a missing Clipboard API uses the copy event without stealing focus', async ({ page }) => {
  await page.goto('/seq?q=logs')
  await page.getByText(event.data.message, { exact: true }).click()
  await page.evaluate(() => {
    Object.defineProperty(navigator, 'clipboard', { value: undefined })
    document.execCommand = command => {
      const e = new ClipboardEvent(command, { clipboardData: new DataTransfer(), cancelable: true })
      document.dispatchEvent(e)
      sessionStorage.setItem('copied', e.clipboardData!.getData('text/plain'))
      return e.defaultPrevented
    }
  })
  await copy(page).press('Enter')
  await expect(copy(page)).toBeFocused()
  const href = await page.getByRole('link', { name: 'Open in new tab' }).getAttribute('href')
  expect(await page.evaluate(() => sessionStorage.getItem('copied'))).toBe(href)
})

test('a rejected clipboard write with no fallback only reports an error', async ({ page }) => {
  const messages: string[] = []
  const errors: Error[] = []
  page.on('pageerror', error => errors.push(error))
  page.on('console', message => {
    if (/copied|could not copy/i.test(message.text())) messages.push(message.text())
  })
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: async () => { throw new Error('Denied') } },
    })
    document.execCommand = () => false
  })
  await page.goto('/seq?q=logs')
  await page.getByText(event.data.message, { exact: true }).click()
  await copy(page).click()
  await page.getByRole('button', { name: 'Copy JSON' }).click()
  await expect.poll(() => messages).toEqual(['Could not copy the link.', 'Could not copy JSON.'])
  expect(errors).toEqual([])
})
