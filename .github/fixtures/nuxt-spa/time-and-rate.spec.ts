import { expect, test, type Request } from '@playwright/test'

const event = { id: 'one', time: '2026-01-01T10:00:00.123Z', data: { message: 'A sample event' } }

test.use({ timezoneId: 'UTC' })

test.beforeEach(async ({ page }) => {
  await page.route('**/fixture-api/seqapi/v1/**', route => {
    const path = new URL(route.request().url()).pathname
    if (path.endsWith('/logs_lifespan')) return route.fulfill({ json: { lifespan: 86400 } })
    if (path.endsWith('/limits')) return route.fulfill({ json: { maxSearchLimit: 100 } })
    if (path.endsWith('/search')) return route.fulfill({ json: { events: [event], total: '1' } })
    if (path.endsWith('/fields') || path.endsWith('/pinned')) return route.fulfill({ json: { fields: [] } })
    if (path.endsWith('/aggregation_ts')) return route.fulfill({ json: {
      error: { code: 'ERROR_CODE_NO' }, aggregations: [{ data: { result: [] } }],
    } })
    return route.fulfill({ status: 404 })
  })
})

test('the time zone changes displayed dates without re-running the search and survives reload', async ({ page }) => {
  const calls: Request[] = []
  page.on('request', request => { if (request.url().endsWith('/search')) calls.push(request) })
  await page.goto('/seq?q=live&from=2026-01-01T09:00:00Z&to=2026-01-01T11:00:00Z')
  await expect(page.getByText('10:00:00.123')).toBeVisible()
  const header = page.getByRole('banner')
  const zone = header.getByRole('button', { name: 'Time zone' })
  await expect(zone).toHaveText('UTC+00:00')
  await expect(page.getByRole('button', { name: 'Time zone' })).toHaveCount(1)
  const box = await zone.boundingBox()
  expect(box!.x).toBeGreaterThan(page.viewportSize()!.width / 2)
  await zone.click()
  const lookup = page.getByRole('combobox', { name: 'Search time zones' })
  await lookup.fill('+05:30')
  await page.getByRole('option', { name: /Asia\/(Calcutta|Kolkata)/ }).click()
  await expect(zone).toHaveText(/^(Calcutta|Kolkata) \(UTC\+05:30\)$/)
  await expect(zone).toHaveAttribute('title', /Asia\/(Calcutta|Kolkata)/)
  await expect(page.getByText('15:30:00.123')).toBeVisible()
  await expect(page.getByText('14:30:00', { exact: true })).toBeVisible()
  expect(calls).toHaveLength(1)
  await page.reload()
  await expect(page.getByText('15:30:00.123')).toBeVisible()
  await expect(zone).toHaveText(/^(Calcutta|Kolkata) \(UTC\+05:30\)$/)
  expect(calls[1].postDataJSON()).toEqual(calls[0].postDataJSON())
})

test('time zones, intervals and action menus share motion and respect reduced motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.goto('/seq?q=live')
  const zone = page.getByRole('button', { name: 'Time zone' })
  const triggers = [
    zone,
    page.getByRole('button', { name: 'Last 5 minutes' }),
    page.getByRole('button', { name: 'Add widget' }).first(),
  ]
  const panel = page.locator('[data-reka-popper-content-wrapper] > [data-state="open"]')
  for (const trigger of triggers) {
    await trigger.click()
    await expect(panel).toHaveCSS('animation-name', 'seq-dropdown-in')
    await expect(panel).toHaveCSS('animation-duration', '0.15s')
    await page.keyboard.press('Escape')
    await expect(panel).toHaveCount(0)
    await expect(trigger).toBeFocused()
  }

  await page.emulateMedia({ reducedMotion: 'reduce' })
  await zone.click()
  await expect(panel).toHaveCSS('animation-name', 'none')
  await expect(page.getByRole('combobox', { name: 'Search time zones' })).toBeFocused()
})

test('the header and fixed interval fit a narrow viewport', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 680 })
  await page.goto('/seq?q=live&from=2026-01-01T09:00:00Z&to=2026-01-01T11:00:00Z')
  const header = page.getByRole('banner')
  await expect(header.getByRole('button', { name: 'Time zone' })).toBeVisible()
  await expect(header.getByRole('link', { name: 'Error groups' })).toBeInViewport({ ratio: 1 })
  const picker = page.getByRole('button').filter({ has: page.locator('time[datetime]') })
  await expect(picker.locator('time')).toHaveCount(2)
  await expect(page.getByRole('button', { name: 'Move interval later' })).toBeInViewport({ ratio: 1 })
  await picker.click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByRole('button', { name: 'Submit' })).toBeVisible()
  expect(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true)
  await dialog.getByRole('button', { name: 'Cancel' }).click()
  await expect(dialog).toHaveCount(0)
})

test('the retention preset uses server seconds and is absent on older servers', async ({ page }) => {
  await page.goto('/seq?q=live')
  await page.getByRole('button', { name: 'Last 5 minutes', expanded: false }).click()
  await page.getByRole('button', { name: 'All available logs' }).click()
  const sent = page.waitForRequest('**/seqapi/v1/search')
  await page.getByRole('button', { name: 'Submit' }).click()
  const body = (await sent).postDataJSON()
  expect(Date.parse(body.to) - Date.parse(body.from)).toBe(86400000)
  expect(new URL(page.url()).searchParams.get('from')).toBe('86400')
  await page.route('**/seqapi/v1/logs_lifespan', route => route.fulfill({ status: 404 }))
  await page.goto('/seq?q=other')
  await expect(page.getByText('A sample event')).toBeVisible()
  await page.getByRole('button', { name: 'Last 5 minutes', expanded: false }).click()
  await expect(page.getByRole('button', { name: 'All available logs' })).toHaveCount(0)
})

test('count rate is validated and changing only the rate reloads the chart and updates ag', async ({ page }) => {
  const calls: Request[] = []
  page.on('request', request => { if (request.url().endsWith('/aggregation_ts')) calls.push(request) })
  const config = { field: 'service', fn: 'count', showType: 'linear-chart', bucketRate: '10s' }
  await page.goto('/seq?q=live&from=30&ag=' + encodeURIComponent(JSON.stringify(config)))
  await expect.poll(() => calls.length).toBe(1)
  expect(calls[0].postDataJSON().aggregations[0]).toMatchObject({ interval: '1000ms', target_bucket_rate: '10s' })
  await page.getByRole('button', { name: 'Widget actions' }).click()
  await page.getByRole('menuitem', { name: 'Edit' }).click()
  const dialog = page.getByRole('dialog')
  const rate = dialog.getByPlaceholder('Automatic')
  await expect(rate).toHaveValue('10s')
  await rate.fill('0s')
  await dialog.getByRole('button', { name: 'Save' }).click()
  await expect(rate).toHaveAttribute('aria-invalid', 'true')
  await rate.fill('2m')
  await dialog.getByRole('button', { name: 'Save' }).click()
  await expect.poll(() => calls.length).toBe(2)
  expect(calls[1].postDataJSON().aggregations[0].target_bucket_rate).toBe('2m')
  await expect.poll(() => JSON.parse(new URL(page.url()).searchParams.get('ag')!).bucketRate).toBe('2m')
})

test('the search page links to mass exports only with the host permission', async ({ page }) => {
  await page.goto('/seq?signedIn=1')
  await expect(page.getByRole('button', { name: 'Search', exact: true })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Mass exports' })).toHaveCount(0)
  await page.goto('/seq?signedIn=1&admin=1')
  await expect(page.getByRole('link', { name: 'Mass exports' })).toHaveAttribute('href', '/seq/admin')
})
