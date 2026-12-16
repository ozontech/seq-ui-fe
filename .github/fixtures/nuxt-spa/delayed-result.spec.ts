import { expect, test } from '@playwright/test'

const id = '7f1dc04e-7b6f-4dc5-8ecc-000000000001'
const pagePath = '/seq/delayed-requests/' + id + '?signedIn=1'
const api = '**/fixture-api/seqapi/v1/async_search/'
const task = {
  status: 'done', progress: 1, disk_usage: '2048',
  started_at: '2026-01-01T10:00:00Z', expires_at: '2099-01-02T10:00:00Z',
  request: {
    query: 'level:error', from: '2026-01-01T08:00:00Z', to: '2026-01-01T09:00:00Z',
    retention: 'seconds:86400', with_docs: true, size: 101,
  },
}

test('direct saved-result link scrolls and sorts through fetch alone', async ({ page }) => {
  const calls: { search_id: string; order: string; offset: number; limit: number }[] = []
  const rows = Array.from({ length: 101 }, (_, index) => ({
    time: new Date(Date.parse(task.request.from) + index * 1000).toISOString(),
    id: 'event-' + index, data: { message: 'Saved event ' + index, service: 'api' },
  }))
  const live: string[] = []
  page.on('request', request => {
    if (/\/seqapi\/v1\/(search|aggregation|aggregation_ts|histogram)$/.test(new URL(request.url()).pathname)) {
      live.push(request.url())
    }
  })
  await page.route(api + 'fetch', route => {
    const body = route.request().postDataJSON()
    calls.push(body)
    const sorted = body.order === 'desc' ? [...rows].reverse() : rows
    const events = sorted.slice(body.offset, body.offset + body.limit)
    return route.fulfill({ json: { ...task, response: { events, total: '101' } } })
  })
  const listPath = '/seq/delayed-requests?status=done'
  await page.goto(pagePath + '&returnTo=' + encodeURIComponent(listPath))
  await expect(page.getByRole('link', { name: 'Back to delayed requests' })).toHaveAttribute('href', listPath)
  const first = page.getByText('Saved event 100', { exact: true })
  await expect(first).toBeVisible()
  await page.getByText('Saved event 1', { exact: true }).scrollIntoViewIfNeeded()
  await expect(page.getByText('Saved event 0', { exact: true })).toBeVisible()
  await first.scrollIntoViewIfNeeded()
  await page.locator('thead svg.cursor-pointer').first().click()
  await expect(page.getByRole('row').nth(1)).toContainText('Saved event 0')
  await expect(first).toHaveCount(0)
  expect(calls).toEqual([
    { search_id: id, order: 'desc', offset: 0, limit: 100 },
    { search_id: id, order: 'desc', offset: 100, limit: 100 },
    { search_id: id, order: 'asc', offset: 0, limit: 100 },
  ])
  expect(live).toEqual([])
})

test('a saved histogram and aggregation render without documents or a live search', async ({ page }) => {
  const calls: string[] = []
  await page.route('**/fixture-api/seqapi/v1/**', route => {
    const endpoint = new URL(route.request().url()).pathname
    if (route.request().method() === 'POST') calls.push(endpoint)
    if (!endpoint.endsWith('/fetch')) return route.fulfill({ json: {} })
    return route.fulfill({ json: {
      ...task,
      request: {
        ...task.request, with_docs: false, size: 0, histogram: { interval: '1m' },
        aggregations: [{ agg_func: 'count', field: 'service' }],
      },
      meta: JSON.stringify([{ fn: 'count', field: 'service', showType: 'table' }]),
      response: {
        total: '12', events: [],
        histogram: { buckets: [{ key: '1767254400000', docCount: '8' }, { key: '1767254460000', docCount: '4' }] },
        aggregations: [{ buckets: [{ key: 'payments', value: 12 }] }],
      },
    } })
  })
  await page.goto(pagePath)
  await expect(page.getByText('Documents were not saved for this request.')).toBeVisible()
  await expect(page.getByText('Messages count', { exact: true })).toBeVisible()
  await expect(page.getByText('Total 12', { exact: true })).toBeVisible()
  await expect(page.locator('canvas').first()).toBeVisible()
  await expect(page.getByText('payments', { exact: true })).toBeVisible()
  const card = page.locator('[data-widget-id]').filter({ hasText: 'payments' })
  await card.getByRole('button', { name: 'Enter fullscreen' }).click()
  const modal = page.getByRole('dialog')
  await expect(modal.getByText('payments', { exact: true })).toBeVisible()
  await modal.getByRole('button', { name: 'Exit fullscreen' }).click()
  await expect(page.getByText('Timestamp', { exact: true })).toHaveCount(0)
  expect(calls).toEqual(['/fixture-api/seqapi/v1/async_search/fetch'])
})

test('refresh distinguishes revoked access, expired and deleted results from an empty result', async ({ page }) => {
  let status = 200
  await page.route(api + 'fetch', route => route.fulfill({
    status, json: status === 200 ? { ...task, response: { events: [], total: '0' } } : {},
  }))
  await page.goto(pagePath)
  await expect(page.getByText('No results.', { exact: true })).toBeVisible()
  status = 403
  await page.getByRole('button', { name: 'Refresh', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('Access denied.')
  await expect(page.getByText(task.request.query)).toHaveCount(0)
  status = 410
  await page.getByRole('button', { name: 'Retry' }).click()
  await expect(page.getByRole('alert')).toContainText('expired')
  status = 404
  await page.getByRole('button', { name: 'Retry' }).click()
  await expect(page.getByRole('alert')).toContainText('unavailable')
})

test('cancel refreshes saved status and confirmed deletion returns to the filtered list', async ({ page }) => {
  let canceled = false
  let deleted = false
  await page.route(api + 'fetch', route => route.fulfill({ json: {
    ...task, status: canceled ? 'canceled' : 'in_progress', progress: 0.25,
  } }))
  await page.route(api + id + '/cancel', route => {
    canceled = true
    return route.fulfill({ status: 200 })
  })
  await page.route(api + id, route => {
    deleted = route.request().method() === 'DELETE'
    return route.fulfill({ status: 200 })
  })
  await page.route(api + 'list', route => route.fulfill({ json: { searches: [] } }))
  const listPath = '/seq/delayed-requests?isOwn=true'
  await page.goto(pagePath + '&returnTo=' + encodeURIComponent(listPath))
  await expect(page.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '25')
  await page.getByRole('button', { name: 'Cancel', exact: true }).click()
  await page.getByRole('button', { name: 'Cancel request' }).click()
  await expect(page.getByText('This delayed request was canceled.')).toBeVisible()
  expect(canceled).toBe(true)
  await page.getByRole('button', { name: 'Delete', exact: true }).click()
  await page.getByRole('button', { name: 'Delete request' }).click()
  await expect(page).toHaveURL(listPath)
  expect(deleted).toBe(true)
})

test('saved pages retry the target page and compare documents from different pages without live lookups', async ({ page }) => {
  const calls: number[] = []
  const live: string[] = []
  page.on('request', request => {
    const path = new URL(request.url()).pathname
    if (/\/seqapi\/v1\/(events?|search|aggregation|aggregation_ts|histogram)\b/.test(path)) live.push(path)
  })
  await page.route(api + 'fetch', route => {
    const { offset } = route.request().postDataJSON()
    calls.push(offset)
    if (offset === 100 && calls.filter(n => n === 100).length === 1) return route.fulfill({ status: 503 })
    const events = Array.from({ length: offset ? 1 : 100 }, (_, i) => ({
      id: 'stored-' + (i + offset), time: task.request.from, data: { message: 'Document ' + (i + offset) },
    }))
    return route.fulfill({ json: { ...task, response: { events, total: '1000' } } })
  })
  await page.goto(pagePath)
  await page.getByRole('button', { name: 'Use pages' }).click()
  const first = page.getByRole('button', { name: 'Page 1', exact: true })
  await expect(first).toHaveAttribute('aria-current', 'page')
  await expect(page.getByRole('button', { name: 'Page 3' })).toHaveCount(0)
  await page.getByRole('button', { name: 'Compare stored-0', exact: true }).click()
  await page.getByRole('button', { name: 'Page 2', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('Could not load page 2. Showing page 1.')
  await expect(page.getByText('Document 0', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Retry' }).click()
  await page.getByRole('button', { name: 'Compare stored-100', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: 'Compare logs' })
  await expect(dialog).toContainText('Document 0')
  await expect(dialog).toContainText('Document 100')
  await dialog.getByRole('button', { name: 'Clear comparison' }).click()
  await page.getByRole('button', { name: 'Use scrolling' }).click()
  await expect(page.getByText('Document 0', { exact: true })).toBeVisible()
  expect(calls).toEqual([0, 0, 100, 100, 0])
  expect(live).toEqual([])
})

test('moving and resizing saved widgets carries their layout into a separately edited request', async ({ page }) => {
  const requests: string[] = []
  const source = {
    ...task, request: {
      ...task.request, size: 0, with_docs: false,
      aggregations: [{ field: 'service', agg_func: 'count' }, { field: 'host', agg_func: 'count' }],
    },
    response: { total: '12', events: [], aggregations: [
      { buckets: [{ key: 'payments', value: 12 }] }, { buckets: [{ key: 'node-1', value: 12 }] },
    ] },
  }
  await page.route('**/fixture-api/seqapi/v1/**', route => {
    const path = new URL(route.request().url()).pathname
    if (path.endsWith('/fields')) return route.fulfill({ json: {
      fields: ['service', 'host', 'worker', 'cluster'].map(name => ({ name, type: 'keyword' })),
    } })
    requests.push(path.split('/').pop()!)
    if (path.endsWith('/start')) return route.fulfill({ json: { search_id: id.slice(0, -1) + '2' } })
    return route.fulfill({ json: source })
  })
  await page.goto(pagePath)
  const widgets = page.locator('[data-widget-id]')
  await expect(widgets.nth(1)).toContainText('node-1')
  await widgets.nth(1).getByRole('button', { name: 'Resize widget' }).press('ArrowDown')
  await widgets.nth(1).getByRole('button', { name: 'Widget actions' }).click()
  await page.getByRole('menuitem', { name: 'Move up' }).click()
  await expect(widgets.first()).toContainText('node-1')
  await expect(widgets.first()).toHaveCSS('height', '380px')
  await expect(widgets.nth(1)).toContainText('payments')
  await page.getByRole('button', { name: 'New delayed request' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('button', { name: 'Edit aggregation 1' }).click()
  await dialog.getByPlaceholder('service').fill('worker')
  await page.getByRole('option', { name: 'worker' }).click()
  await dialog.getByRole('button', { name: 'Save', exact: true }).click()
  await dialog.getByRole('button', { name: 'Add aggregation' }).click()
  await expect(dialog.getByRole('button', { name: 'Preview' })).toHaveCount(0)
  await dialog.getByPlaceholder('service').fill('cluster')
  await page.getByRole('option', { name: 'cluster' }).click()
  await dialog.getByRole('button', { name: 'Create', exact: true }).click()
  await expect(dialog).toContainText('count (cluster)')
  await expect(dialog).toContainText('count (worker)')
  expect(requests).toEqual(['fetch'])
  const start = page.waitForRequest(api + 'start')
  await dialog.getByRole('button', { name: 'Start request' }).click()
  const body = (await start).postDataJSON()
  expect(body.aggregations.map((item: { field: string }) => item.field)).toEqual(['worker', 'service', 'cluster'])
  expect(JSON.parse(body.meta)[0]).toMatchObject({ field: 'worker', height: 380 })
})
