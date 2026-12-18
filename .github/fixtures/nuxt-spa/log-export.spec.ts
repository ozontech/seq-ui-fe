import { test, expect, type Request } from '@playwright/test'
import { readFile } from 'node:fs/promises'

const group = '18446744073709551615'
const event = {
  id: 'one', time: '2026-03-01T10:01:00Z',
  data: { message: 'Export fixture', service: 'api', _group_hash: group, _service_release: 'v1' },
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(window, 'showSaveFilePicker', { value: undefined }))
  await page.route('**/fixture-api/seqapi/v1/**', route => {
    const endpoint = new URL(route.request().url()).pathname.split('/').pop()
    if (endpoint === 'limits') return route.fulfill({ json: { maxExportLimit: 37, maxParallelExportRequests: 1 } })
    if (endpoint === 'search') return route.fulfill({ json: { events: [event] } })
    if (endpoint === 'fields') return route.fulfill({ json: { fields: [{ name: 'service', type: 'keyword' }] } })
    if (endpoint === 'pinned') return route.fulfill({ json: { fields: [] } })
    return route.fulfill({ status: 404 })
  })
})

test('export streams the applied search and exact time window, keeping the draft and host credentials', async ({ page }) => {
  const calls: Request[] = []
  const searches: Request[] = []
  page.on('request', request => { if (request.url().endsWith('/search')) searches.push(request) })
  const file = JSON.stringify(event) + '\n'
  await page.route('**/seqapi/v1/export', route => {
    calls.push(route.request())
    return route.fulfill({ body: file })
  })
  await page.goto('/seq?q=applied')
  await expect(page.getByText('Export fixture')).toBeVisible()
  const editor = page.locator('.cm-content')
  await editor.press('ControlOrMeta+a')
  await page.keyboard.insertText('draft')
  await page.getByRole('button', { name: 'Export logs' }).click()
  const dialog = page.getByRole('dialog', { name: 'Export logs' })
  await expect(dialog.locator('.cm-content')).toHaveText('applied')
  expect(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true)
  await expect(dialog.getByLabel('Limit')).toHaveValue('37')
  const download = page.waitForEvent('download')
  await dialog.getByRole('button', { name: 'Download JSONL' }).click()
  const result = await download
  expect(result.suggestedFilename()).toMatch(/\.jsonl$/)
  expect(await readFile(await result.path(), 'utf8')).toBe(file)
  await expect(dialog).toHaveCount(0)
  await expect(editor).toHaveText('draft')
  expect(searches).toHaveLength(1)
  expect(calls).toHaveLength(1)
  const { query, from, to } = searches[0].postDataJSON()
  expect(calls[0].postDataJSON()).toEqual({ query, from, to, limit: 37, offset: 0, format: 'jsonl' })
  expect(calls[0].headers()['x-seq-fixture']).toBe('host')
})

test('CSV export validates fields and limits, then downloads a local edit after retry', async ({ page }) => {
  const requests: Request[] = []
  const csv = 'service\napi\n'
  await page.route('**/seqapi/v1/export', route => {
    requests.push(route.request())
    if (requests.length === 1) return route.fulfill({ status: 429, body: 'Busy' })
    return route.fulfill({ body: csv, contentType: 'text/csv' })
  })
  await page.goto('/seq?q=original')
  await page.getByRole('button', { name: 'Export logs' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('CSV', { exact: true }).check()
  const limit = await dialog.getByLabel('Limit').boundingBox()
  const offset = await dialog.getByLabel('Offset').boundingBox()
  expect(limit!.x + limit!.width).toBeLessThan(offset!.x)
  const submit = dialog.getByRole('button', { name: 'Download CSV' })
  for (const field of ['timestamp', 'level', 'message']) await dialog.getByLabel('Remove ' + field).click()
  await expect(submit).toBeDisabled()
  const field = dialog.getByRole('combobox', { name: 'CSV fields' })
  await field.fill('serv')
  await expect(dialog.getByRole('option', { name: 'service', exact: true })).toBeVisible()
  await field.press('ArrowDown')
  await field.press('Enter')
  await expect(dialog.getByLabel('Remove service')).toBeVisible()
  await dialog.getByLabel('Limit').fill('38')
  await expect(submit).toBeDisabled()
  await dialog.getByLabel('Limit').fill('12')
  await dialog.getByLabel('Offset').fill('3')
  await dialog.locator('.cm-content').press('ControlOrMeta+a')
  await page.keyboard.insertText('edited')
  await submit.click()
  await expect(dialog.getByRole('alert')).toContainText('Parallel export limit')
  const download = page.waitForEvent('download')
  await submit.click()
  const result = await download
  expect(await readFile(await result.path(), 'utf8')).toBe(csv)
  expect(requests).toHaveLength(2)
  expect(requests[1].postDataJSON()).toMatchObject({
    format: 'csv', fields: ['service'], query: 'edited', limit: 12, offset: 3,
  })
  await expect(page.locator('.cm-content')).toHaveText('original')
  await expect(page).toHaveURL(/\?q=original$/)
})

test('export interval is local and closing the form restores the applied range', async ({ page }) => {
  const requests: Request[] = []
  await page.route('**/seqapi/v1/export', route => {
    requests.push(route.request())
    return route.fulfill({ body: JSON.stringify(event) + '\n' })
  })
  const from = '2026-03-01T10:00:00.000Z'
  const to = '2026-03-01T10:10:00.000Z'
  await page.goto(`/seq?q=applied&from=${from}&to=${to}`)
  const trigger = page.getByRole('button', { name: 'Export logs' })
  const dialog = page.getByRole('dialog', { name: 'Export logs' })
  await trigger.click()
  const url = page.url()
  await dialog.getByLabel('Move interval earlier').click()
  await dialog.getByRole('button', { name: 'Download JSONL' }).click()
  await expect(dialog).toHaveCount(0)
  expect(requests[0].postDataJSON()).toMatchObject({
    from: '2026-03-01T09:55:00.000Z', to: '2026-03-01T10:05:00.000Z',
  })
  await trigger.click()
  await dialog.getByRole('button', { name: 'Download JSONL' }).click()
  await expect(dialog).toHaveCount(0)
  expect(requests[1].postDataJSON()).toMatchObject({ from, to })
  await expect(page).toHaveURL(url)
})

test('export can be cancelled during the request without saving a partial file', async ({ page }) => {
  const downloads: string[] = []
  page.on('download', item => downloads.push(item.suggestedFilename()))
  await page.route('**/seqapi/v1/export', () => {})
  await page.goto('/seq?q=')
  await page.getByRole('button', { name: 'Export logs' }).click()
  const failure = page.waitForEvent('requestfailed', request => request.url().endsWith('/export'))
  const dialog = page.getByRole('dialog', { name: 'Export logs' })
  await expect(dialog.getByRole('button', { name: 'Download JSONL' })).toBeEnabled()
  const before = await dialog.boundingBox()
  const pending = page.waitForRequest('**/seqapi/v1/export')
  await page.getByRole('button', { name: 'Download JSONL' }).click()
  await pending
  await expect(dialog.getByRole('progressbar')).toBeVisible()
  expect(await dialog.boundingBox()).toEqual(before)
  await page.getByRole('button', { name: 'Cancel download' }).click()
  await failure
  await expect(page.getByRole('button', { name: 'Download JSONL' })).toBeVisible()
  await expect(page.getByRole('alert')).toHaveCount(0)
  expect(downloads).toEqual([])
})

test('search links to error groups and preserves uint64 identifiers in log cards', async ({ page }) => {
  await page.goto('/seq?env=demo')
  await expect(page.getByRole('button', { name: 'Export logs' })).toHaveCount(0)
  const sections = page.getByRole('banner').getByRole('navigation', { name: 'Sections' })
  const groups = sections.getByRole('link', { name: 'Error groups' })
  await expect(page.getByRole('link', { name: 'Error groups' })).toHaveCount(1)
  await expect(groups).toHaveAttribute('href', '/seq/error-groups?env=demo')
  await groups.click()
  await expect(page.getByRole('navigation', { name: 'Error group reports' })).toBeVisible()
  await expect(groups).toHaveAttribute('aria-current', 'page')
  await expect(sections.getByRole('link', { name: 'Log search' })).toHaveAttribute('href', '/seq?env=demo')
  await page.goto('/seq?env=demo&q=fixture')
  await page.getByText('Export fixture').click()
  const link = page.getByRole('link', { name: new RegExp(group) })
  const url = new URL((await link.getAttribute('href'))!, page.url())
  expect(url.pathname).toBe('/seq/error-groups/' + group)
  expect(Object.fromEntries(url.searchParams)).toEqual({ service: 'api', release: 'v1', env: 'demo' })
})

test('Enter accepts an active completion before it can export the edited expression', async ({ page }) => {
  const calls: Request[] = []
  await page.clock.install()
  await page.route('**/seqapi/v1/export', route => {
    calls.push(route.request())
    return route.fulfill({ body: 'row\n' })
  })
  await page.goto('/seq?q=original')
  await expect(page.getByText('Export fixture')).toBeVisible()
  await page.getByRole('button', { name: 'Export logs' }).click()
  const dialog = page.getByRole('dialog')
  const editor = dialog.locator('.cm-content')
  await expect(dialog.getByLabel('Limit')).toHaveValue('37')
  await editor.press('ControlOrMeta+a')
  await editor.pressSequentially('serv')
  const suggestions = dialog.locator('.cm-tooltip-autocomplete')
  await expect(suggestions).toContainText('service')
  // CodeMirror briefly ignores accidental keystrokes when the list first appears.
  await page.clock.runFor(120)
  await editor.press('Enter')
  await expect(editor).toHaveText('service:""')
  await expect(suggestions).toHaveCount(0)
  expect(calls).toHaveLength(0)
  await dialog.getByLabel('Limit').fill('0')
  await editor.press('Enter')
  await expect(dialog.getByRole('button', { name: 'Download JSONL' })).toBeDisabled()
  expect(calls).toHaveLength(0)
  await dialog.getByLabel('Limit').fill('7')
  const file = page.waitForEvent('download')
  await editor.press('Enter')
  await file
  await expect(dialog).toHaveCount(0)
  expect(calls).toHaveLength(1)
  expect(calls[0].postDataJSON()).toMatchObject({ query: 'service:""', format: 'jsonl', limit: 7 })
  await expect(page.locator('.cm-content')).toHaveText('original')
})

test('export reopens with the previous format and limit, keeping the offset on the same search only', async ({ page }) => {
  const calls: Request[] = []
  await page.route('**/seqapi/v1/export', route => {
    calls.push(route.request())
    return route.fulfill({ body: 'message\nexample\n', contentType: 'text/csv' })
  })
  await page.goto('/seq?q=original')
  const open = page.getByRole('button', { name: 'Export logs' })
  const dialog = page.getByRole('dialog')
  const csv = dialog.getByLabel('CSV', { exact: true })
  await open.click()
  await csv.check()
  await dialog.getByLabel('Limit').fill('10')
  await dialog.getByLabel('Offset').fill('20')
  const file = page.waitForEvent('download')
  await dialog.locator('.cm-content').press('Enter')
  await file
  await expect(dialog).toHaveCount(0)
  await open.click()
  await expect(csv).toBeChecked()
  await expect(dialog.getByLabel('Limit')).toHaveValue('10')
  await expect(dialog.getByLabel('Offset')).toHaveValue('20')
  await dialog.getByLabel('Offset').fill('30')
  const next = page.waitForEvent('download')
  await dialog.getByRole('button', { name: 'Download CSV' }).click()
  await next
  await expect(dialog).toHaveCount(0)
  expect(calls.map(call => call.postDataJSON().offset)).toEqual([20, 30])
  const editor = page.locator('.cm-content')
  await editor.press('ControlOrMeta+a')
  await page.keyboard.insertText('another')
  const result = page.waitForResponse('**/seqapi/v1/search')
  await editor.press('Enter')
  await result
  await open.click()
  await expect(dialog.locator('.cm-content')).toHaveText('another')
  await expect(csv).toBeChecked()
  await expect(dialog.getByLabel('Limit')).toHaveValue('10')
  await expect(dialog.getByLabel('Offset')).toHaveValue('0')
})
