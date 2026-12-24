import { expect, test } from '@playwright/test'

test('detail suggestions follow the group and draft service without changing the applied URL', async ({ page }) => {
  const details: { group_hash: string; service?: string; release?: string }[] = []
  await page.route('**/fixture-api/errorgroups/v1/*', route => {
    const path = route.request().url().split('/').at(-1)
    if (path === 'services') return route.fulfill({ json: { services: ['unrelated'] } })
    if (path === 'releases') return route.fulfill({ json: { releases: ['unrelated-1'] } })
    if (path === 'hist') return route.fulfill({ json: { buckets: [], interval: 600 } })
    if (path === 'service_filters') return route.fulfill({ json: { filters: [] } })
    if (path !== 'details') return route.fulfill({ status: 404 })
    const body = route.request().postDataJSON()
    details.push(body)
    const { group_hash, service } = body
    const names = group_hash === '1' ? ['api', 'worker'] : ['queue']
    const distribution = (items: string[]) => items.map(value => ({ value, percent: 100 / items.length }))
    return route.fulfill({ json: {
      group_hash, message: 'Group ' + group_hash, seen_total: 2,
      distributions: {
        by_service: distribution(service ? [service] : names),
        by_release: service ? distribution([service + '-1']) : null,
      },
    } })
  })
  await page.goto('/seq/error-groups/1?source=log&release=orphan')
  const service = page.getByLabel('Service', { exact: true })
  const release = page.getByLabel('Release', { exact: true })
  const options = (label: string) => page.getByLabel(label, { exact: true }).evaluate(
    (field: HTMLInputElement) => Array.from(field.list?.options ?? [], item => item.value),
  )
  await expect(release).toBeDisabled()
  await expect(release).toHaveValue('')
  await expect.poll(() => options('Service')).toEqual(['api', 'worker'])
  expect(details[0]).toEqual({ group_hash: '1', source: 'log' })
  const original = page.url()
  await service.fill('ap')
  await expect.poll(() => options('Service')).toEqual(['api', 'worker'])
  await expect.poll(() => options('Release')).toEqual([])
  await service.fill('api')
  await expect.poll(() => options('Release')).toEqual(['api-1'])
  await release.fill('api-1')
  await service.fill('worker')
  await expect(release).toHaveValue('')
  await expect.poll(() => options('Release')).toEqual(['worker-1'])
  await expect(page).toHaveURL(original)
  await service.fill('')
  await expect(release).toBeDisabled()
  await expect.poll(() => options('Release')).toEqual([])
  await page.goto('/seq/error-groups/2?service=queue')
  await expect.poll(() => options('Service')).toEqual(['queue'])
  await expect.poll(() => options('Release')).toEqual(['queue-1'])
})

test('clearing a release pair preserves unique and the other filters for the next comparison', async ({ page }) => {
  await page.route('**/fixture-api/errorgroups/v1/*', route => {
    if (!route.request().url().endsWith('/diff_by_releases')) {
      return route.fulfill({ json: { services: ['api'], releases: ['a', 'b', 'c', 'd'] } })
    }
    const { releases: [first, second] } = route.request().postDataJSON()
    const row = (hash: string, seen: number) => ({
      hash, message: (seen ? 'Both ' : 'Only ') + first, source: 'log',
      release_infos: { [first]: { seen_total: 1 }, [second]: { seen_total: seen } },
    })
    return route.fulfill({ json: { groups: [row('1', 10), row('2', 0)], total: 2 } })
  })
  await page.goto('/seq/error-groups/diff?service=api&env=test&source=log&order=oldest&release1=a&release2=b&unique=true')
  await expect(page.getByRole('link', { name: 'Only a' })).toBeVisible()
  await page.getByRole('button', { name: 'Clear comparison' }).click()
  await page.getByRole('button', { name: 'Clear', exact: true }).click()
  await expect(page.getByLabel('First release')).toHaveValue('')
  await expect(page).toHaveURL(url => !url.searchParams.has('release1') && !url.searchParams.has('release2'))
  expect(Object.fromEntries(new URL(page.url()).searchParams)).toEqual({
    service: 'api', env: 'test', source: 'log', order: 'oldest', unique: 'true',
  })
  await page.getByLabel('First release').fill('c')
  await page.getByLabel('Second release').fill('d')
  await page.getByRole('button', { name: 'Compare', exact: true }).click()
  await expect(page.getByRole('checkbox', { name: 'Only in one release' })).toBeChecked()
  await expect(page.getByRole('link', { name: 'Only c' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Both c' })).toHaveCount(0)
})
