import { expect, test } from '@playwright/test'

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
  const search = page.waitForRequest('**/fixture-api/seqapi/v1/search')
  await page.goto('/seq?q=fixture')
  expect((await search).headers()['x-seq-fixture']).toBe('host')

  await page.getByText('Fixture log', { exact: true }).click()
  await expect(page.getByRole('link', { name: 'trace-1' })).toHaveAttribute('href', '/traces/trace-1')

  const popup = page.waitForEvent('popup')
  await page.getByRole('button', { name: 'Open in new tab' }).click()
  await expect(await popup).toHaveURL(/\/seq\/logs\/event-1$/)
})

test('a direct log URL renders the host field and preserves the default fields', async ({ page }) => {
  await page.goto('/seq/logs/event-1')

  await expect(page.getByRole('link', { name: 'trace-1' })).toHaveAttribute('href', '/traces/trace-1')
  await expect(page.getByText('Fixture log', { exact: true })).toBeVisible()
})
