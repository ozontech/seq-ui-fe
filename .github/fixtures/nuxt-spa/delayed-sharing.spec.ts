import { expect, test } from '@playwright/test'

const id = '00000000-0000-4000-8000-000000000017'
const base = '/seq/delayed-requests'
const entry = {
  search_id: id, owner_name: 'alice', status: 'done', progress: 1, disk_usage: '4096',
  started_at: '2026-01-01T10:00:00Z', expires_at: '2099-01-01T00:00:00Z',
  request: {
    query: 'service:billing', from: '2026-01-01T08:00:00Z', to: '2026-01-01T09:00:00Z',
    retention: '24h', with_docs: true, size: 100,
  },
}
const events = Array.from({ length: 100 }, (_, index) => ({
  id: 'evt-' + index, time: entry.request.from, data: { message: 'Saved row ' + index },
}))

test('list and detail copy a clean source-aware link while local navigation retains filters', async ({ page }) => {
  await page.addInitScript(() => {
    let text = ''
    Object.defineProperty(navigator, 'clipboard', {
      value: {
        writeText: async (value: string) => { text = value },
        readText: async () => text,
      },
    })
  })
  await page.route('**/async_search/list', route => route.fulfill({ json: { searches: [entry] } }))
  await page.route('**/async_search/fetch', route => route.fulfill({
    json: { ...entry, response: { events, total: '1000' } },
  }))
  const list = base + '?signedIn=1&env=qa&author=alice&status=done&search=billing#mine'
  await page.goto(list)
  const expected = new URL(base + '/' + id + '?env=qa', page.url()).href
  const read = () => page.evaluate(() => navigator.clipboard.readText())
  const copy = page.getByRole('button', { name: 'Copy link', exact: true })
  await copy.click()
  await expect.poll(read).toBe(expected)
  await expect(page).toHaveURL(url => url.pathname + url.search + url.hash === list)
  await page.evaluate(() => navigator.clipboard.writeText(''))
  await page.getByRole('link', { name: entry.request.query }).click()
  await expect(page).toHaveURL(url => url.searchParams.get('returnTo') === list)
  await expect(page.getByRole('heading', { name: 'Delayed request', exact: true })).toBeVisible()
  await copy.click()
  await expect.poll(read).toBe(expected)
  await expect(page.getByRole('link', { name: 'Back to delayed requests' })).toHaveAttribute('href', list)
  await expect(page.getByText('Matching events', { exact: false })).toHaveText('Matching events 1000')
  await expect(page.getByText('Document limit', { exact: false })).toHaveText('Document limit 100')
  await expect(page.getByText('Loaded documents', { exact: false })).toHaveText('Loaded documents 100')
  await expect(page.getByText('More events matched than could be saved.')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Load more' })).toHaveCount(0)
  await page.getByText('Saved row 0', { exact: true }).click()
  await page.getByRole('button', { name: 'Copy permalink' }).click()
  const permalink = new URL('/seq/logs/evt-0?env=qa', page.url()).href
  await expect.poll(read).toBe(permalink)
  await expect(page.getByRole('link', { name: 'Open in new tab' })).toHaveAttribute('href', permalink)
})

test('a missing match count is unknown and distinct from a zero result', async ({ page }) => {
  let response: { events: typeof events; total?: string } = { events: events.slice(0, 1) }
  await page.route('**/async_search/fetch', route => route.fulfill({ json: { ...entry, response } }))
  await page.goto(base + '/' + id + '?signedIn=1')
  await expect(page.getByText('Matching events')).toHaveText('Matching events Unknown')
  await expect(page.getByText('Document limit')).toHaveText('Document limit 100')
  await expect(page.getByText('Loaded documents')).toHaveText('Loaded documents 1')
  await expect(page.getByText('More events matched than could be saved.')).toHaveCount(0)
  response = { events: [], total: '0' }
  await page.reload()
  await expect(page.getByText('Matching events')).toHaveText('Matching events 0')
  await expect(page.getByText('Loaded documents')).toHaveText('Loaded documents 0')
})
