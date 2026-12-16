import { expect, test } from '@playwright/test'

const group = {
  hash: '18446744073709551615', message: 'Rejected event', source: 'worker',
  seen_total: 12, first_seen_at: '2026-01-01T10:00:00Z', last_seen_at: '2026-01-01T11:00:00Z',
}

test.beforeEach(async ({ page }) => {
  await page.route('**/fixture-api/errorgroups/v1/*', route => {
    const endpoint = new URL(route.request().url()).pathname.split('/').pop()
    switch (endpoint) {
      case 'hist':
        return route.fulfill({ json: { interval: 60, buckets: [] } })
      case 'details':
        return route.fulfill({ json: { ...group, group_hash: group.hash, distributions: {} } })
      case 'services':
        return route.fulfill({ json: { services: ['example'] } })
      case 'releases':
        return route.fulfill({ json: { releases: ['r1', 'r2'] } })
      case 'service_filters':
        return route.fulfill({ json: { filters: [] } })
      default:
        return route.fulfill({ status: 404 })
    }
  })
})

test('top groups preserve filters, retry a failed page and return from a uint64 detail URL', async ({ page }) => {
  const offsets: number[] = []
  await page.route('**/fixture-api/errorgroups/v1/top_groups', route => {
    const body = route.request().postDataJSON()
    expect(body).toMatchObject({ env: 'prod', time_range: { duration: '1h' }, with_total: true })
    offsets.push(body.offset)
    if (offsets.length === 2) return route.fulfill({ status: 503 })
    const row = body.offset ? { ...group, hash: '17', message: 'Another event' } : group
    return route.fulfill({ json: { groups: [row], total: 2 } })
  })
  const path = '/seq/error-groups/top?env=prod&duration=1h'
  await page.goto(path)
  const link = page.getByRole('link', { name: group.message })
  await expect(link).toBeVisible()
  await page.getByRole('button', { name: 'Load more' }).click()
  await expect(link).toBeVisible()
  await page.getByRole('button', { name: 'Retry' }).click()
  await expect(page.getByRole('link', { name: 'Another event' })).toBeVisible()
  expect(offsets).toEqual([0, 1, 1])
  await link.click()
  await expect(page).toHaveURL(url => url.pathname === '/seq/error-groups/' + group.hash &&
    url.searchParams.get('source') === group.source && url.searchParams.get('returnTo') === path)
  await page.getByRole('link', { name: 'Back to top groups' }).click()
  await expect(page).toHaveURL(path)
  await expect(link).toBeVisible()
})

test('release comparison swaps locally, loads past filtered pages and restores both releases', async ({ page }) => {
  const offsets: number[] = []
  await page.route('**/fixture-api/errorgroups/v1/diff_by_releases', route => {
    const body = route.request().postDataJSON()
    expect(body.service).toBe('example')
    expect(body.releases.slice().sort()).toEqual(['r1', 'r2'])
    offsets.push(body.offset)
    const row = {
      ...group,
      hash: body.offset ? group.hash : '12',
      message: body.offset ? group.message : 'Shared event',
      release_infos: { r1: { seen_total: 4 }, r2: { seen_total: body.offset ? 0 : 7 } },
    }
    return route.fulfill({ json: { groups: [row], total: 2 } })
  })
  await page.goto('/seq/error-groups/diff?service=example')
  await page.getByLabel('First release').fill('r1')
  await page.getByLabel('Second release').fill('r1')
  const submit = page.getByRole('button', { name: 'Compare', exact: true })
  await expect(submit).toBeDisabled()
  await page.getByLabel('Second release').fill('r2')
  await submit.click()
  await expect(page.getByRole('link', { name: 'Shared event' })).toBeVisible()
  await page.getByRole('button', { name: 'Swap releases' }).click()
  await expect(page.getByLabel('First release')).toHaveValue('r2')
  await page.getByText('Only in one release', { exact: true }).click()
  const link = page.getByRole('link', { name: group.message })
  await expect(link).toBeVisible()
  expect(offsets).toEqual([0, 1])
  const url = page.url()
  await link.click()
  await page.getByRole('link', { name: 'Back to release comparison' }).click()
  await expect(page).toHaveURL(url)
  await expect(page.getByLabel('Second release')).toHaveValue('r1')
  await expect(page.getByRole('checkbox', { name: 'Only in one release' })).toBeChecked()
  await page.getByRole('button', { name: 'Clear comparison' }).click()
  await page.getByRole('button', { name: 'Clear', exact: true }).click()
  await expect(page.getByLabel('First release')).toHaveValue('')
  await expect(page).toHaveURL(url => !url.searchParams.has('release1') && !url.searchParams.has('release2'))
})
