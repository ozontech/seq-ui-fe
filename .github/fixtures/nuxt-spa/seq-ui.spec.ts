import { expect, test, type Request } from '@playwright/test'

const event = {
  id: 'event-1',
  time: '2026-01-01T10:00:00Z',
  data: { message: 'Fixture log', trace_id: 'trace-1' },
}

test.beforeEach(async ({ context }) => {
  await context.route('**/fixture-api/seqapi/v1/**', async (route) => {
    const endpoint = new URL(route.request().url()).pathname.split('/').at(-1)
    switch (endpoint) {
      case 'search':
        return route.fulfill({ json: { events: [event], total: '1' } })
      case event.id:
        return route.fulfill({ json: { event } })
      case 'event-2':
        return route.fulfill({ json: { event: { ...event, id: endpoint, data: { message: 'Second log' } } } })
      case 'empty':
        return route.fulfill({ json: {} })
      case 'fields':
      case 'pinned':
        return route.fulfill({ json: { fields: [] } })
      case 'histogram':
        return route.fulfill({ json: { histogram: { buckets: [] } } })
      default:
        return route.fulfill({ status: 404 })
    }
  })
})

test('search expands a log and opens its permalink under the host prefix', async ({ page }) => {
  const searches: Request[] = []
  page.on('request', (request) => {
    if (request.url().endsWith('/seqapi/v1/search')) searches.push(request)
  })
  await page.goto('/seq?q=fixture')

  await page.getByText('Fixture log', { exact: true }).click()
  expect(searches.map(request => request.postDataJSON().query)).toEqual(['fixture'])
  expect(searches[0].headers()['x-seq-fixture']).toBe('host')
  await expect(page.getByRole('link', { name: 'trace-1' })).toHaveAttribute('href', '/traces/trace-1')

  const popup = page.waitForEvent('popup')
  await page.getByRole('button', { name: 'Open in new tab' }).click()
  await expect(await popup).toHaveURL(/\/seq\/logs\/event-1$/)
})

test('a direct log URL renders the host field and preserves the default fields', async ({ page }) => {
  const requests: string[] = []
  page.on('request', (request) => {
    const path = new URL(request.url()).pathname
    if (path.endsWith('/search') || path.includes('/events/')) requests.push(path)
  })
  await page.goto('/seq/logs/event-1')

  await expect(page.getByRole('link', { name: 'trace-1' })).toHaveAttribute('href', '/traces/trace-1')
  await expect(page.getByText('Fixture log', { exact: true })).toBeVisible()
  expect(requests).toEqual(['/fixture-api/seqapi/v1/events/event-1'])
})

test('changing the log ID updates the same page and supports browser history', async ({ page }) => {
  await page.goto('/seq/logs/event-1')
  const first = page.getByText('Fixture log', { exact: true })
  const second = page.getByText('Second log', { exact: true })
  await expect(first).toBeVisible()
  await page.getByRole('link', { name: 'Next log' }).click()
  await expect(second).toBeVisible()
  await expect(first).toHaveCount(0)
  await page.goBack()
  await expect(first).toBeVisible()
  await expect(second).toHaveCount(0)
})

test('navigating away cancels the pending event request', async ({ page }) => {
  const pending = page.waitForRequest('**/events/event-1')
  await page.route('**/events/event-1', () => { /* Keep the first request pending. */ })
  await page.goto('/seq/logs/event-1')
  const request = await pending
  await expect(page.getByRole('status')).toContainText('Loading log')
  const cancelled = page.waitForEvent('requestfailed', failed => failed === request)
  await page.getByRole('link', { name: 'Next log' }).click()
  await cancelled
  await expect(page.getByText('Second log', { exact: true })).toBeVisible()
  await expect(page.getByRole('alert')).toHaveCount(0)
})

for (const id of ['missing', 'empty']) {
  test(`shows NotFound for ${id} events`, async ({ page }) => {
    await page.goto(`/seq/logs/${id}`)
    await expect(page.getByText('Log not found', { exact: false })).toBeVisible()
  })
}

test('a failed log request can be retried without navigating away', async ({ page }) => {
  await page.route('**/events/event-1', route => route.abort('failed'), { times: 1 })
  await page.goto('/seq/logs/event-1')
  await expect(page.getByRole('alert')).toContainText('Could not load log')
  await page.getByRole('button', { name: 'Retry' }).click()
  await expect(page.getByText('Fixture log', { exact: true })).toBeVisible()
  await expect(page.getByRole('alert')).toHaveCount(0)
})
