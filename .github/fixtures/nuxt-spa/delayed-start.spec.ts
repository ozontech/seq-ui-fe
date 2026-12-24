import { test, expect, type Request } from '@playwright/test'
import { readFile } from 'node:fs/promises'

const id = '7f1dc04e-7b6f-4dc5-8ecc-000000000075'
const api = '**/fixture-api/seqapi/v1/async_search/'
const event = {
  id: 'one', time: '2026-03-01T10:01:00Z', data: { message: 'Search result', service: 'api' },
}
const saved = {
  status: 'done', progress: 1, disk_usage: '2048',
  started_at: '2026-03-01T10:01:00Z', expires_at: '2099-03-02T10:01:00Z',
  request: {
    query: 'original', from: '2026-03-01T09:00:00Z', to: '2026-03-01T10:01:00Z',
    retention: 'seconds:172800', with_docs: true, size: 37,
  },
  response: { events: [event], total: '1' },
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(window, 'showSaveFilePicker', { value: undefined }))
  await page.route('**/fixture-api/seqapi/v1/**', route => {
    const path = new URL(route.request().url()).pathname
    if (path.endsWith('/limits')) return route.fulfill({ json: { maxExportLimit: 37 } })
    if (path.endsWith('/search')) return route.fulfill({ json: { events: [event] } })
    if (path.endsWith('/fields') || path.endsWith('/pinned')) return route.fulfill({ json: { fields: [] } })
    if (path.endsWith('/aggregation')) return route.fulfill({ json: { aggregations: [{ buckets: [] }] } })
    if (path.endsWith('/fetch')) return route.fulfill({ json: saved })
    return route.fulfill({ status: 404 })
  })
})

test('anonymous sessions cannot start, list or fetch delayed requests', async ({ page }) => {
  const calls: string[] = []
  page.on('request', req => { if (req.url().includes('/async_search/')) calls.push(req.url()) })
  await page.goto('/seq?q=original')
  await expect(page.getByText('Search result')).toBeVisible()
  await expect(page.getByText('Run in background')).toHaveCount(0)
  await expect(page.getByText('Delayed requests')).toHaveCount(0)
  for (const suffix of ['', '/' + id]) {
    await page.goto('/seq/delayed-requests' + suffix)
    await expect(page.getByText('Sign in to use delayed requests.')).toBeVisible()
  }
  expect(calls).toEqual([])
})

test('background submission uses the executed search, its exact window and widgets, then opens the saved result', async ({ page }) => {
  const tasks: Request[] = []
  let release!: () => void
  const gate = new Promise<void>(resolve => { release = resolve })
  const searches: Request[] = []
  page.on('request', req => { if (req.url().endsWith('/search')) searches.push(req) })
  await page.route(api + 'start', async route => {
    tasks.push(route.request())
    await gate
    return route.fulfill({ json: { search_id: id } })
  })
  const config = { fn: 'count', field: 'service', showType: 'chart', width: 5, height: 380 }
  await page.goto('/seq?signedIn=1&env=demo&q=original&histogram=true&ag=' + encodeURIComponent(JSON.stringify(config)))
  await expect(page.getByText('Search result')).toBeVisible()
  await expect(page.getByRole('link', { name: 'Delayed requests' })).toHaveAttribute('href', '/seq/delayed-requests?env=demo')
  await page.locator('.cm-content').press('ControlOrMeta+a')
  await page.keyboard.insertText('draft')
  await page.getByRole('button', { name: 'Run in background' }).first().click()
  const dialog = page.getByRole('dialog', { name: 'New delayed request' })
  await expect(dialog.locator('.cm-content')).toHaveText('original')
  await dialog.getByLabel('Retention (days)').fill('6')
  const submit = dialog.getByRole('button', { name: 'Start request' })
  await expect(submit).toBeDisabled()
  await dialog.getByLabel('Retention (days)').fill('2')
  const before = await dialog.boundingBox()
  await submit.click()
  await expect(submit).toHaveAttribute('aria-busy', 'true')
  await expect(dialog.locator('.cm-content')).toBeVisible()
  expect(await dialog.boundingBox()).toEqual(before)
  release()
  await expect(page).toHaveURL('/seq/delayed-requests/' + id + '?env=demo')
  await expect(page.getByText('Completed', { exact: true })).toBeVisible()
  expect(tasks).toHaveLength(1)
  expect(searches).toHaveLength(1)
  const { query, from, to } = searches[0].postDataJSON()
  expect(tasks[0].headers()['x-seq-fixture']).toBe('host')
  const body = tasks[0].postDataJSON()
  expect(body).toMatchObject({
    query, from, to, with_docs: false, size: 0, retention: '48h',
    aggregations: [{ field: 'service', agg_func: 'count' }], histogram: { interval: expect.any(String) },
  })
  expect(JSON.parse(body.meta)).toEqual([config])
})

test('heavy search action keeps the unsent draft and reports a rejected background request', async ({ page }) => {
  const calls: Request[] = []
  await page.route('**/seqapi/v1/search', route => route.fulfill({ json: {
    error: { code: 'ERROR_CODE_QUERY_TOO_HEAVY' },
  } }))
  await page.route(api + 'start', route => {
    calls.push(route.request())
    return route.fulfill({ status: 403 })
  })
  await page.goto('/seq?signedIn=1&q=heavy')
  await expect(page.getByRole('alert')).toContainText('shorter time range')
  await page.locator('.cm-content').press('ControlOrMeta+a')
  await page.keyboard.insertText('draft')
  await page.getByRole('alert').getByRole('button', { name: 'Run in background' }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.locator('.cm-content')).toHaveText('heavy')
  await dialog.getByText('Documents', { exact: true }).click()
  await expect(dialog.getByRole('button', { name: 'Start request' })).toBeDisabled()
  await dialog.getByText('Documents', { exact: true }).click()
  await dialog.getByLabel('Document limit').fill('37')
  await dialog.getByRole('button', { name: 'Start request' }).click()
  await expect(dialog.getByRole('alert')).toContainText('Access denied')
  await dialog.getByRole('button', { name: 'Cancel' }).click()
  await expect(page.locator('.cm-content')).toHaveText('draft')
  expect(calls).toHaveLength(1)
  expect(calls[0].postDataJSON()).toMatchObject({ query: 'heavy', size: 37, with_docs: true })
})

test('saved export uses the task ID only, and editing creates a separate request', async ({ page }) => {
  const calls: Request[] = []
  const starts: Request[] = []
  const live: Request[] = []
  page.on('request', request => {
    if (/seqapi\/v1\/(search|aggregation|histogram|export)$/.test(request.url())) live.push(request)
  })
  const csv = 'timestamp,level,message\n2026-03-01,debug,first\n'
  await page.route(api + 'export', route => {
    calls.push(route.request())
    return route.fulfill({ body: csv, contentType: 'text/csv' })
  })
  await page.route(api + 'start', route => {
    starts.push(route.request())
    return route.fulfill({ json: { search_id: id.slice(0, -1) + '6' } })
  })
  await page.goto('/seq/delayed-requests/' + id + '?signedIn=1')
  await page.getByRole('button', { name: 'Export logs' }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog).toContainText(id)
  await expect(dialog.locator('.cm-content')).toHaveCount(0)
  await dialog.getByLabel('CSV', { exact: true }).check()
  const download = page.waitForEvent('download')
  await dialog.getByRole('button', { name: 'Download CSV' }).click()
  const result = await download
  expect(await readFile(await result.path(), 'utf8')).toBe(csv)
  expect(calls[0].postDataJSON()).toEqual({
    search_id: id, limit: 37, offset: 0, fields: ['timestamp', 'level', 'message'], format: 'csv',
  })
  await page.getByRole('button', { name: 'New delayed request' }).click()
  await expect(dialog.getByLabel('Retention (days)')).toHaveValue('2')
  await dialog.locator('.cm-content').press('ControlOrMeta+a')
  await page.keyboard.insertText('changed')
  await dialog.getByRole('button', { name: 'Start request' }).click()
  await expect(page).toHaveURL('/seq/delayed-requests/' + id.slice(0, -1) + '6')
  expect(starts[0].postDataJSON()).toMatchObject({ query: 'changed', retention: '48h', with_docs: true, size: 37 })
  expect(live).toHaveLength(0)
})
