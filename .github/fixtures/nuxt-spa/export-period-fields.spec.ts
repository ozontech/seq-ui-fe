import { expect, test, type Request } from '@playwright/test'

test('mass exports resolve a custom relative duration at confirmation time', async ({ page }) => {
  const api = '**/fixture-api/massexport/v1/'
  const starts: Request[] = []
  await page.route(api + 'jobs', r => r.fulfill({ json: { exports: [] } }))
  await page.route(api + 'start', r => {
    starts.push(r.request())
    return r.fulfill({ json: { session_id: 'report' } })
  })
  await page.clock.install({ time: new Date('2026-01-01T10:00:00Z') })
  await page.goto('/seq/admin?signedIn=1&admin=1')
  await page.getByRole('button', { name: 'New export' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Export name').fill('Report')
  await dialog.getByLabel('Query').fill('service:api')
  const duration = dialog.getByRole('spinbutton', { name: 'Duration' })
  await expect(duration).toHaveValue('5')
  const unit = dialog.getByRole('combobox', { name: 'Duration unit' })
  await expect(unit).toHaveText('minutes')
  await duration.fill('0')
  const create = dialog.getByRole('button', { name: 'Create export' })
  await expect(create).toBeDisabled()
  await duration.fill('2')
  await expect(create).toBeEnabled()
  await unit.click()
  await page.getByRole('option', { name: 'hours' }).click()
  await expect(create).toBeEnabled()
  await page.clock.setFixedTime(new Date('2026-01-01T10:11:00Z'))
  await create.click()
  await expect.poll(() => starts.length).toBe(1)
  expect(starts[0].postDataJSON()).toEqual({
    name: 'Report', query: 'service:api', from: '2026-01-01T08:11:00.000Z', to: '2026-01-01T10:11:00.000Z',
  })
})

const id = '7f1dc04e-7b6f-4dc5-8ecc-000000000001'
const task = {
  search_id: id, owner_name: 'tester', status: 'done', progress: 1, disk_usage: '2048',
  started_at: '2026-01-01T10:00:00Z', expires_at: '2099-01-02T10:00:00Z',
  request: {
    query: 'level:error', from: '2026-01-01T08:00:00Z', to: '2026-01-01T09:00:00Z',
    retention: 'seconds:86400', with_docs: true, size: 101,
  },
}

for (const source of ['list', 'details']) {
  test('delayed CSV from the ' + source + ' offers catalogue fields missing from loaded documents', async ({ page }) => {
    const calls: Request[] = []
    let fetches = 0
    await page.addInitScript(() => Object.defineProperty(window, 'showSaveFilePicker', { value: undefined }))
    await page.route('**/fixture-api/seqapi/v1/**', route => {
      const endpoint = new URL(route.request().url()).pathname.split('/').pop()
      switch (endpoint) {
        case 'fields': return route.fulfill({ json: { fields: [{ name: 'late_field', type: 'keyword' }] } })
        case 'limits': return route.fulfill({ json: { maxExportLimit: 101 } })
        case 'list': return route.fulfill({ json: { searches: [task] } })
        case 'fetch': {
          fetches++
          const events = Array.from({ length: 100 }, (_, index) => ({
            id: 'event-' + index, time: task.request.from, data: { message: 'Saved event ' + index, raw_field: 'api' },
          }))
          return route.fulfill({ json: { ...task, response: { events, total: '101' } } })
        }
        case 'export':
          calls.push(route.request())
          return route.fulfill({ body: 'message,late_field\n', contentType: 'text/csv' })
        default: return route.fulfill({ json: {} })
      }
    })
    await page.goto('/seq/delayed-requests' + (source === 'list' ? '' : '/' + id) + '?signedIn=1')
    await page.getByRole('button', { name: 'Export logs' }).click()
    const dialog = page.getByRole('dialog')
    await dialog.getByLabel('CSV', { exact: true }).check()
    const input = dialog.getByRole('combobox', { name: 'CSV fields' })
    if (source === 'details') {
      await input.fill('raw')
      await expect(dialog.getByRole('option', { name: 'raw_field', exact: true })).toBeVisible()
    }
    await input.fill('late')
    await dialog.getByRole('option', { name: 'late_field', exact: true }).click()
    await dialog.getByRole('button', { name: 'Download CSV' }).click()
    await expect.poll(() => calls.length).toBe(1)
    expect(calls[0].postDataJSON()).toMatchObject({
      search_id: id, format: 'csv', fields: expect.arrayContaining(['late_field']),
    })
    expect(fetches).toBe(source === 'list' ? 0 : 1)
  })
}
