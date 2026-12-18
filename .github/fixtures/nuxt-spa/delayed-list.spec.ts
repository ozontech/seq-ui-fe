import { expect, test, type Request } from '@playwright/test'

const id = (n: number) => '7f1dc04e-7b6f-4dc5-8ecc-' + String(n).padStart(12, '0')
const item = (n: number, status = 'done') => ({
  search_id: id(n), owner_name: 'tester', status, progress: status === 'done' ? 1 : 0.125, disk_usage: '2048',
  started_at: '2026-01-01T10:00:00Z', expires_at: '2099-01-02T10:00:00Z',
  request: {
    query: 'Query ' + n, from: '2026-01-01T08:00:00Z', to: '2026-01-01T09:00:00Z',
    retention: 'seconds:86400', with_docs: false, size: 0,
  },
})
const api = '**/fixture-api/seqapi/v1/async_search/'
const path = '/seq/delayed-requests?signedIn=1'

test('list filters status and owner remotely, searches loaded queries locally and preserves the return URL', async ({ page }) => {
  const calls: Request[] = []
  await page.route(api + 'list', route => {
    calls.push(route.request())
    return route.fulfill({ json: { searches: [item(1), item(2)] } })
  })
  await page.goto(path)
  await expect(page.getByRole('link', { name: 'Query 1' })).toBeVisible()
  expect(calls[0].headers()['x-seq-fixture']).toBe('host')
  expect(calls[0].postDataJSON()).toEqual({ offset: 0, limit: 20 })
  await page.getByText('Only mine', { exact: true }).click()
  await page.getByLabel('Status', { exact: true }).click()
  await page.getByRole('option', { name: 'Completed' }).click()
  await page.getByRole('button', { name: 'Apply filters' }).click()
  await expect.poll(() => calls.length).toBe(2)
  expect(calls[1].postDataJSON()).toEqual({ offset: 0, limit: 20, owner_name: 'tester', status: 'done' })
  await page.getByLabel('Search loaded requests').fill('query 2')
  await page.getByRole('button', { name: 'Apply filters' }).click()
  await expect(page.getByRole('link', { name: 'Query 1' })).toHaveCount(0)
  const link = page.getByRole('link', { name: 'Query 2' })
  await expect(link).toBeVisible()
  expect(calls).toHaveLength(2)
  const target = new URL(await link.getAttribute('href') || '', page.url())
  expect(target.pathname).toBe('/seq/delayed-requests/' + id(2))
  expect(target.searchParams.get('returnTo')).toBe(new URL(page.url()).pathname + new URL(page.url()).search)
  await page.goBack()
  await expect(page.getByRole('link', { name: 'Query 1' })).toBeVisible()
  await expect(page.getByLabel('Owner')).toHaveValue('tester')
  expect(calls).toHaveLength(2)
})

test('list reconciles a completion during cancellation, confirms deletion and handles revoked permissions', async ({ page }) => {
  let searches = [item(1, 'in_progress'), item(2, 'canceled'), item(3, 'error'), {
    ...item(4), expires_at: '2020-01-01T00:00:00Z',
  }]
  let cancels = 0
  let deletions = 0
  await page.route(api + 'list', r => r.fulfill({ json: { searches } }))
  await page.route(api + id(1) + '/cancel', r => {
    expect(r.request().method()).toBe('POST')
    cancels++
    searches[0] = item(1)
    return r.fulfill({ status: 200 })
  })
  await page.route(api + id(1), r => {
    expect(r.request().method()).toBe('DELETE')
    if (++deletions === 1) return r.fulfill({ status: 401 })
    searches = searches.slice(1)
    return r.fulfill({ status: 200 })
  })
  await page.goto(path)
  const row = page.getByRole('row').filter({ hasText: 'Query 1' })
  await expect(row.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '12.5')
  await expect(row).toContainText('2 KiB')
  await expect(page.getByText('Expired', { exact: true })).toBeVisible()
  await expect(page.getByRole('table').getByText('Canceled', { exact: true })).toBeVisible()
  await expect(page.getByRole('table').getByText('Failed', { exact: true })).toBeVisible()
  await row.getByRole('button', { name: 'Cancel' }).click()
  await page.getByRole('button', { name: 'Go back' }).click()
  expect(cancels).toBe(0)
  await row.getByRole('button', { name: 'Cancel' }).click()
  await page.getByRole('button', { name: 'Cancel request' }).click()
  await expect(row).toContainText('Completed')
  expect(cancels).toBe(1)
  await expect(row.getByRole('button', { name: 'Cancel' })).toHaveCount(0)
  await row.getByRole('button', { name: 'Delete' }).click()
  expect(deletions).toBe(0)
  await page.getByRole('button', { name: 'Delete request' }).click()
  await expect(row.getByRole('alert')).toHaveText('Access denied.')
  await row.getByRole('button', { name: 'Delete' }).click()
  await page.getByRole('button', { name: 'Delete request' }).click()
  await expect(row).toHaveCount(0)
  expect(deletions).toBe(2)
})

test('paging through local matches retries the same offset and reports an incomplete server response', async ({ page }) => {
  const offsets: number[] = []
  await page.route(api + 'list', r => {
    const body = r.request().postDataJSON()
    offsets.push(body.offset)
    if (offsets.length === 2) return r.fulfill({ status: 503 })
    if (!body.offset) return r.fulfill({ json: { searches: Array.from({ length: 20 }, (_, i) => item(i)) } })
    return r.fulfill({ json: {
      searches: [item(22)], error: { code: 'ERROR_CODE_PARTIAL_RESPONSE', message: 'Some requests unavailable' },
    } })
  })
  await page.goto(path + '&search=22')
  await expect(page.getByText('No matches in the loaded requests.')).toBeVisible()
  await page.getByRole('button', { name: 'Load more' }).click()
  await page.getByRole('button', { name: 'Retry' }).click()
  await expect(page.getByRole('link', { name: 'Query 22' })).toBeVisible()
  await expect(page.getByText('Some requests unavailable')).toBeVisible()
  expect(offsets).toEqual([0, 20, 20])
})
