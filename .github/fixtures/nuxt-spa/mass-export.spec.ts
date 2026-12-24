import { expect, test, type Request } from '@playwright/test'

const path = '/seq/admin?signedIn=1&admin=1'
const api = '**/fixture-api/massexport/v1/'
const job = (id: string, status = 'START') => ({
  id, status, user_id: 'tester', progress: status === 'FINISH' ? 1 : 0.125,
  links: 'https://files.example/' + id, packed_size: 2048, unpacked_size: 8192,
  started_at: '2026-03-01T10:00:00Z', duration: '5m35s',
  finished_at: status === 'FINISH' ? '2026-03-01T10:05:35Z' : '0001-01-01T00:00:00Z',
})

test('anonymous and non-admin users cannot read or change mass exports', async ({ page }) => {
  const calls: string[] = []
  await page.route(api + '*', route => {
    calls.push(route.request().url())
    return route.fulfill({ json: { exports: [] } })
  })
  for (const url of ['/seq/admin', '/seq/admin?signedIn=1', '/seq/admin?admin=1']) {
    await page.goto(url)
    await expect(page.getByRole('alert')).toContainText('Access denied')
    await expect(page.getByRole('button', { name: 'New export' })).toHaveCount(0)
    await expect(page.getByRole('table')).toHaveCount(0)
  }
  expect(calls).toEqual([])
})

test('a mass export validates local time, retains its draft on error and never submits on close', async ({ page }) => {
  const attempts: Request[] = []
  const jobs: Request[] = []
  await page.route(api + 'jobs', r => {
    jobs.push(r.request())
    return r.fulfill({ json: { exports: attempts.length === 2 ? [job('report')] : [] } })
  })
  await page.route(api + 'start', r => {
    attempts.push(r.request())
    if (attempts.length === 1) return r.fulfill({ status: 500 })
    return r.fulfill({ json: { session_id: 'report' } })
  })
  await page.goto(path)
  await expect(page.getByText('No mass exports found.')).toBeVisible()
  expect(jobs[0].method()).toBe('GET')
  expect(jobs[0].headers()['x-seq-fixture']).toBe('host')
  const open = page.getByRole('button', { name: 'New export' })
  await open.click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('button', { name: 'Cancel' }).click()
  await open.click()
  await dialog.getByRole('button', { name: 'Close form' }).click()
  expect(attempts).toHaveLength(0)
  await open.click()
  const submit = dialog.getByRole('button', { name: 'Create export' })
  await expect(submit).toBeDisabled()
  await dialog.getByLabel('Export name').fill('Report')
  await dialog.getByLabel('Query').fill('service:api')
  await dialog.getByRole('combobox', { name: 'Time range' }).click()
  await page.getByRole('option', { name: 'Fixed dates' }).click()
  await dialog.getByLabel('From', { exact: true }).fill('2026-03-01T10:00')
  await dialog.getByLabel('To', { exact: true }).fill('2026-03-01T09:00')
  await expect(submit).toBeDisabled()
  await dialog.getByLabel('To', { exact: true }).fill('2026-03-01T11:00')
  await dialog.getByLabel('Time zone', { exact: true }).fill('Unknown/City')
  await expect(submit).toBeDisabled()
  await dialog.getByLabel('Time zone', { exact: true }).fill('Asia/Tokyo')
  await submit.click()
  await expect(dialog.getByRole('alert')).toContainText('Could not confirm creation')
  await expect(dialog.getByLabel('Export name')).toHaveValue('Report')
  await expect(dialog.getByLabel('Query')).toHaveValue('service:api')
  expect(attempts[0].postDataJSON()).toEqual({
    name: 'Report', query: 'service:api', from: '2026-03-01T01:00:00.000Z', to: '2026-03-01T02:00:00.000Z',
  })
  await submit.click()
  await expect(dialog).toHaveCount(0)
  await expect(page.getByRole('row').filter({ hasText: 'report' })).toContainText('Started')
  expect(attempts).toHaveLength(2)
  expect(jobs).toHaveLength(2)
})

test('mass exports restore interrupted jobs, check changes before canceling and expose only safe links', async ({ page }) => {
  const calls: string[] = []
  let current = job('active')
  const finished = job('finished', 'FINISH')
  const failed = { ...job('failed', 'FAIL'), error: 'Worker unavailable' }
  const unsafe = { ...job('invalid', 'FINISH'), links: 'javascript:alert(1)' }
  await page.route(api + '*', route => {
    const endpoint = new URL(route.request().url()).pathname.split('/').pop()!
    calls.push(endpoint)
    if (endpoint === 'jobs') return route.fulfill({ json: { exports: [current, finished, failed, unsafe] } })
    expect(route.request().postDataJSON()).toEqual({ session_id: 'active' })
    if (endpoint === 'check') return route.fulfill({ json: current })
    if (endpoint === 'cancel') current = job('active', 'CANCEL')
    return route.fulfill({ status: 200 })
  })
  await page.goto(path)
  const row = page.getByRole('row').filter({ hasText: 'active' })
  await expect(row.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '12.5')
  await expect(row).toContainText('2 KiB')
  await expect(page.getByRole('link', { name: 'Open result' })).toHaveAttribute('href', finished.links)
  await expect(page.getByText('Worker unavailable')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Restore' })).toHaveCount(1)
  await row.getByRole('button', { name: 'Refresh' }).click()
  await expect.poll(() => calls.join(' ')).toBe('jobs check')
  await row.getByRole('button', { name: 'Restore' }).click()
  await expect.poll(() => calls.slice(-3).join(' ')).toBe('check restore check')
  const cancel = row.getByRole('button', { name: 'Cancel' })
  await cancel.click()
  await page.getByRole('button', { name: 'Keep running' }).click()
  expect(calls).not.toContain('cancel')
  await cancel.click()
  current = job('active', 'FINISH')
  await page.getByRole('button', { name: 'Cancel export' }).click()
  await expect(row.getByRole('alert')).toContainText('status changed')
  await expect(row).toContainText('Completed')
  expect(calls).not.toContain('cancel')
  current = job('active')
  await page.getByRole('button', { name: 'Refresh all' }).click()
  await cancel.click()
  await page.getByRole('button', { name: 'Cancel export' }).click()
  await expect(row).toContainText('Canceled')
  expect(calls.slice(-3)).toEqual(['check', 'cancel', 'check'])
  await expect(row.getByRole('button', { name: 'Restore' })).toHaveCount(0)
})

test('row refreshes stay independent and losing server access hides all jobs', async ({ page }) => {
  let release!: () => void
  const gate = new Promise<void>(resolve => { release = resolve })
  await page.route(api + 'jobs', r => r.fulfill({ json: { exports: [job('first'), job('second')] } }))
  await page.route(api + 'check', async route => {
    if (route.request().postDataJSON().session_id === 'first') {
      await gate
      return route.fulfill({ status: 403 })
    }
    return route.fulfill({ json: job('second', 'FINISH') })
  })
  await page.goto(path)
  const first = page.getByRole('row').filter({ hasText: 'first' })
  const second = page.getByRole('row').filter({ hasText: 'second' })
  const refresh = first.getByRole('button', { name: 'Refresh' })
  const before = await refresh.boundingBox()
  await refresh.click()
  await expect(first).toHaveAttribute('aria-busy', 'true')
  await expect(refresh).toHaveAttribute('aria-busy', 'true')
  expect(await refresh.boundingBox()).toEqual(before)
  await second.getByRole('button', { name: 'Refresh' }).click()
  await expect(second).toContainText('Completed')
  release()
  await expect(page.getByRole('alert')).toContainText('Access denied')
  await expect(page.getByRole('table')).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'New export' })).toHaveCount(0)
})
