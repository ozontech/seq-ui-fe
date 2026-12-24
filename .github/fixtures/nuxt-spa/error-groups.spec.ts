import { expect, test, type Request } from '@playwright/test'

const group = {
  hash: '18446744073709551615', message: 'Queue is full', source: 'worker',
  seen_total: 12, first_seen_at: '2026-01-01T10:00:00Z', last_seen_at: '2026-01-01T11:00:00Z',
}

test.beforeEach(async ({ page }) => {
  await page.route('**/fixture-api/errorgroups/v1/*', route => {
    const endpoint = new URL(route.request().url()).pathname.split('/').pop()
    switch (endpoint) {
      case 'hist':
        return route.fulfill({ json: {
          interval: 60, buckets: [{ time: group.first_seen_at, count: 8 }, { time: group.last_seen_at, count: 4 }],
        } })
      case 'details':
        return route.fulfill({ json: {
          ...group, group_hash: group.hash, log_tags: { service: 'api', error_group: group.hash },
          distributions: { by_filter: { zone: [{ value: 'east', percent: 75 }, { value: 'west', percent: 25 }] } },
        } })
      case 'services':
        return route.fulfill({ json: { services: ['api'] } })
      case 'releases':
        return route.fulfill({ json: { releases: ['r1', 'r2'] } })
      case 'service_filters':
        return route.fulfill({ json: { filters: [{ key: 'zone', values: ['east', 'west'] }] } })
      case 'groups':
        return route.fulfill({ json: { groups: [group], total: 1 } })
      default:
        return route.fulfill({ status: 404 })
    }
  })
})

test('the copied group URL preserves the service, environment and current filters', async ({ page }) => {
  await page.goto('/seq/error-groups/' + group.hash + '?env=qa&service=api&filter.zone=east')
  await page.evaluate(() => {
    let text = ''
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: async (value: string) => { text = value }, readText: async () => text },
    })
  })
  await page.getByRole('button', { name: 'Copy link' }).click()
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(page.url())
})

test('service filters and new groups survive detail navigation, distribution changes and chart period changes', async ({ page }) => {
  const calls: Request[] = []
  page.on('request', request => { if (request.url().includes('/errorgroups/v1/')) calls.push(request) })
  const requests = (name: string) => calls.filter(request => request.url().endsWith('/' + name))
  await page.goto('/seq/error-groups?env=prod')
  await expect(page.getByText('Choose a service to see its error groups.')).toBeVisible()
  expect(requests('groups')).toHaveLength(0)
  await page.getByLabel('Service', { exact: true }).fill('api')
  await page.getByLabel('Release', { exact: true }).fill('r1')
  await page.getByLabel('zone', { exact: true }).fill('west')
  await page.getByRole('button', { name: 'Apply filters' }).click()
  const row = page.getByRole('link', { name: group.message })
  await expect(row).toBeVisible()
  const all = requests('groups').find(request => !request.postDataJSON().filter.is_new)!
  expect(all.headers()['x-seq-fixture']).toBe('host')
  expect(all.postDataJSON()).toMatchObject({
    service: 'api', env: 'prod', release: 'r1', order: 'frequent', filter: { custom: { zone: 'west' }, is_new: false },
    time_range: { duration: '24h' }, with_total: true, offset: 0,
  })
  await page.getByRole('button', { name: 'New groups' }).click()
  await expect.poll(() => requests('groups').some(request => request.postDataJSON().filter.is_new)).toBe(true)
  await page.getByLabel('Sort by').click()
  await page.getByRole('option', { name: 'Last seen' }).click()
  await expect.poll(() => requests('groups').at(-1)?.postDataJSON().order).toBe('latest')
  expect(requests('hist')).toHaveLength(1)
  expect(requests('hist')[0].postDataJSON().filter).toEqual({ custom: { zone: 'west' } })
  const path = page.url()
  await row.click()
  await expect(page.getByRole('heading', { name: 'Error group ' + group.hash })).toBeVisible()
  const logs = page.getByRole('link', { name: 'View logs' })
  await expect(logs).toBeVisible()
  const target = new URL(await logs.getAttribute('href') || '', path)
  expect(target.pathname).toMatch(/^\/seq\/?$/)
  expect(target.searchParams.get('q')).toBe('service:"api" AND error_group:"' + group.hash + '"')
  expect(requests('details')[0].postDataJSON()).toEqual({
    group_hash: group.hash, service: 'api', source: 'worker', release: 'r1', env: 'prod', filter: { custom: { zone: 'west' } },
  })
  await page.getByRole('button', { name: /east/ }).click()
  await expect.poll(() => requests('details').at(-1)?.postDataJSON().filter.custom.zone).toBe('east')
  await page.getByLabel('Period').click()
  await page.getByRole('option', { name: 'Last hour' }).click()
  await expect.poll(() => requests('hist').at(-1)?.postDataJSON().time_range.duration).toBe('1h')
  expect(requests('details')).toHaveLength(2)
  await page.getByRole('link', { name: 'Back to error groups' }).click()
  await expect(page).toHaveURL(path)
  await expect(page.getByLabel('zone', { exact: true })).toHaveValue('west')
  await expect(page.getByRole('button', { name: 'New groups' })).toHaveAttribute('aria-pressed', 'true')
})

test('failed pagination keeps groups and retries at the same offset independently of histogram errors', async ({ page }) => {
  const offsets: number[] = []
  await page.route('**/fixture-api/errorgroups/v1/groups', route => {
    const body = route.request().postDataJSON()
    if (body.filter.is_new) return route.fulfill({ json: { groups: [], total: 0 } })
    offsets.push(body.offset)
    if (offsets.length === 2) return route.fulfill({ status: 503 })
    const row = body.offset ? { ...group, hash: '2', message: 'Timeout' } : group
    return route.fulfill({ json: { groups: [row], total: 2 } })
  })
  await page.route('**/fixture-api/errorgroups/v1/hist', route => route.fulfill({ status: 403 }))
  await page.goto('/seq/error-groups?service=api')
  await expect(page.getByText(/Could not load histogram/)).toBeVisible()
  await page.getByRole('button', { name: 'Load more' }).click()
  const error = page.getByRole('alert').filter({ hasText: 'Could not load error groups' })
  await expect(error).toBeVisible()
  await expect(page.getByRole('link', { name: group.message })).toBeVisible()
  await error.getByRole('button', { name: 'Retry' }).click()
  await expect(page.getByRole('link', { name: 'Timeout' })).toBeVisible()
  expect(offsets).toEqual([0, 1, 1])
})

test('invalid details never load data or navigate to an external return URL', async ({ page }) => {
  const calls: string[] = []
  page.on('request', request => { if (request.url().includes('/errorgroups/v1/')) calls.push(request.url()) })
  await page.goto('/seq/error-groups/18446744073709551616?returnTo=//invalid.example')
  await expect(page.getByRole('alert')).toHaveText('Invalid error group ID.')
  await expect(page.getByRole('link', { name: 'Back to error groups' })).toHaveAttribute('href', '/seq/error-groups')
  expect(calls).toEqual([])
})

test('direct detail links work without a service and custom periods use absolute boundaries', async ({ page }) => {
  const calls: Request[] = []
  page.on('request', request => { if (request.url().includes('/errorgroups/v1/')) calls.push(request) })
  await page.goto('/seq/error-groups/' + group.hash + '?duration=all')
  await expect(page.getByRole('heading', { name: group.message })).toBeVisible()
  expect(calls.find(r => r.url().endsWith('/details'))?.postDataJSON()).toEqual({ group_hash: group.hash })
  expect(calls.find(r => r.url().endsWith('/hist'))?.postDataJSON()).toEqual({ group_hash: group.hash })
  await page.getByLabel('Period').click()
  await page.getByRole('option', { name: 'Custom range' }).click()
  await page.getByLabel('From (local)').fill('2026-01-01T10:00')
  await page.getByLabel('To (local)').fill('2026-01-01T09:00')
  const apply = page.getByRole('button', { name: 'Apply range' })
  await expect(apply).toBeDisabled()
  await page.getByLabel('To (local)').fill('2026-01-01T11:00')
  await apply.click()
  await expect.poll(() => calls.filter(r => r.url().endsWith('/hist')).length).toBe(2)
  const bounds = new URL(page.url()).searchParams
  expect(bounds.has('duration')).toBe(false)
  expect(Date.parse(bounds.get('to')!) - Date.parse(bounds.get('from')!)).toBe(3_600_000)
  expect(calls.filter(r => r.url().endsWith('/hist'))[1].postDataJSON().time_range).toEqual({
    from: bounds.get('from'), to: bounds.get('to'),
  })
  expect(calls.filter(r => r.url().endsWith('/details'))).toHaveLength(1)
})
