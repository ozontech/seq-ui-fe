import { expect, test, type Request } from '@playwright/test'

const sample = {
  hash: '7', message: 'Timeout', source: 'worker', seen_total: 2,
  first_seen_at: '2026-01-01T12:00:00Z', last_seen_at: '2026-01-01T12:00:00Z',
}

test.beforeEach(async ({ page }) => {
  await page.route('**/fixture-api/errorgroups/v1/*', route => {
    const endpoint = route.request().url().split('/').at(-1)
    if (endpoint === 'hist') return route.fulfill({ json: {
      buckets: [{ time: sample.first_seen_at, count: 2 }], interval: 3600,
    } })
    if (endpoint === 'details') return route.fulfill({ json: { ...sample, group_hash: sample.hash } })
    if (endpoint === 'groups' || endpoint === 'top_groups') return route.fulfill({ json: { groups: [sample], total: 1 } })
    return route.fulfill({ json: { services: [], releases: [], filters: [] } })
  })
})

test('short links and custom inputs cannot submit reports shorter than ten minutes', async ({ page }) => {
  const requests: Request[] = []
  page.on('request', request => { if (/\/(hist|groups|top_groups)$/.test(request.url())) requests.push(request) })
  const issue = page.getByText('Choose a period of at least 10 minutes.')
  await page.goto('/seq/error-groups/top?duration=0m')
  await expect(issue).toBeVisible()
  await page.goto('/seq/error-groups/top?duration=599s')
  await expect(issue).toBeVisible()
  await page.goto('/seq/error-groups?service=api&from=2026-01-01T12:00:00Z&to=2026-01-01T12:09:59Z')
  await expect(issue).toBeVisible()
  await page.goto('/seq/error-groups?service=api&from=2026-01-01T12:00:00Z&to=2026-01-01T12:00:00Z')
  await expect(issue).toBeVisible()
  const apply = page.getByRole('button', { name: 'Apply range' })
  await expect(apply).toBeDisabled()
  await page.getByLabel('From (local)').fill('2026-01-01T12:00')
  await page.getByLabel('To (local)').fill('2026-01-01T12:09:59')
  await expect(apply).toBeDisabled()
  expect(requests).toHaveLength(0)
  await page.getByLabel('To (local)').fill('2026-01-01T12:10')
  await apply.click()
  await expect(page.getByRole('link', { name: sample.message })).toBeVisible()
  await expect(issue).not.toBeVisible()
  await expect.poll(() => requests.length).toBe(3)
  for (const request of requests) {
    const { from, to } = request.postDataJSON().time_range
    expect(Date.parse(to) - Date.parse(from)).toBe(600_000)
  }
})

test('sparse histogram permits zoom into quiet time and rejects tiny selections', async ({ page }) => {
  const requests: Request[] = []
  page.on('request', request => { if (request.url().endsWith('/hist')) requests.push(request) })
  await page.goto('/seq/error-groups/7?from=2026-01-01T00:00:00Z&to=2026-01-02T00:00:00Z')
  const plot = page.locator('.u-over')
  async function select(width: number, left = 0.1) {
    await expect(plot).toBeVisible()
    await plot.scrollIntoViewIfNeeded()
    const area = (await plot.boundingBox())!
    const x = area.x + area.width * left
    const y = area.y + area.height * 0.5
    await page.mouse.move(x, y)
    await page.mouse.down()
    await page.mouse.move(x + area.width * width, y, { steps: 5 })
    await page.mouse.up()
  }
  await select(0.005)
  await expect(page.getByText('Choose a period of at least 10 minutes.')).toBeVisible()
  expect(requests).toHaveLength(1)
  await select(0.1)
  await expect.poll(() => requests.length).toBe(2)
  const { from, to } = requests[1].postDataJSON().time_range
  expect(Date.parse(from)).toBeGreaterThan(Date.parse('2026-01-01T00:00:00Z'))
  expect(Date.parse(to)).toBeLessThan(Date.parse('2026-01-01T06:00:00Z'))

  await page.goto('/seq/error-groups/7?from=2026-01-01T00:00:00Z&to=2026-01-02T00:00:00Z')
  await select(0.2, 0.005)
  await expect.poll(() => requests.length).toBe(4)
  expect(requests[3].postDataJSON().time_range.from).toBe('2026-01-01T00:00:00.000Z')
})

test('All and New retain pages and counts until a shared filter changes', async ({ page }) => {
  const calls: string[] = []
  await page.route('**/fixture-api/errorgroups/v1/groups', route => {
    const { filter, offset, order } = route.request().postDataJSON()
    const name = filter.is_new ? 'New' : 'All'
    const message = [name, offset, order].join(' ')
    calls.push(message)
    const row = { ...sample, hash: String(offset + 1), message }
    return route.fulfill({ json: { groups: [row], total: filter.is_new ? 2 : 3 } })
  })
  await page.goto('/seq/error-groups?service=api')
  const all = page.getByRole('button', { name: /All groups/ })
  const recent = page.getByRole('button', { name: /New groups/ })
  const more = page.getByRole('button', { name: 'Load more' })
  await expect(all).toContainText('3')
  await expect(recent).toContainText('2')
  await more.click()
  await expect(page.getByText('All 1 frequent')).toBeVisible()
  await recent.click()
  await expect(page.getByText('New 0 frequent')).toBeVisible()
  await more.click()
  await expect(page.getByText('New 1 frequent')).toBeVisible()
  await all.click()
  await expect(page.getByText('All 1 frequent')).toBeVisible()
  await recent.click()
  await expect(page.getByText('New 1 frequent')).toBeVisible()
  expect(calls).toHaveLength(4)
  await page.getByLabel('Sort by').click()
  await page.getByRole('option', { name: 'Last seen' }).click()
  await expect(page.getByText('New 0 latest')).toBeVisible()
  await all.click()
  await expect(page.getByText('All 0 latest')).toBeVisible()
  await expect(page.getByText('All 1 frequent')).toHaveCount(0)
  expect(calls.sort()).toEqual(['All 0 frequent', 'All 0 latest', 'All 1 frequent', 'New 0 frequent', 'New 0 latest', 'New 1 frequent'])
})

test('release column links follow swaps and preserve the service and ordering', async ({ page }) => {
  await page.route('**/fixture-api/errorgroups/v1/diff_by_releases', route => route.fulfill({ json: {
    groups: [{ ...sample, release_infos: { r1: { seen_total: 1 }, r2: { seen_total: 0 } } }], total: 1,
  } }))
  await page.goto('/seq/error-groups/diff?service=api&env=test&source=worker&release1=r1&release2=r2&order=oldest')
  await page.getByRole('button', { name: 'Swap releases' }).click()
  await expect(page.getByLabel('First release')).toHaveValue('r2')
  const url = page.url()
  const headers = page.getByRole('link', { name: /^Occurrences in / })
  await expect(headers).toHaveText(['Occurrences in r2', 'Occurrences in r1'])
  for (const release of ['r2', 'r1']) {
    await headers.filter({ hasText: 'Occurrences in ' + release }).click()
    await expect(page.getByLabel('Release', { exact: true })).toHaveValue(release)
    expect(Object.fromEntries(new URL(page.url()).searchParams)).toEqual({
      service: 'api', env: 'test', source: 'worker', order: 'oldest', duration: 'all', release,
    })
    await page.goBack()
    await expect(page).toHaveURL(url)
  }
})
