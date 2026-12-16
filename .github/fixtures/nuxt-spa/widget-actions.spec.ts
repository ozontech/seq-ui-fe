import { expect, test } from '@playwright/test'

test('histogram titles distinguish partial sums, empty data and a failed refresh', async ({ page }) => {
  let refresh = 0
  const histogram = { buckets: [{ key: '1767261600000', docCount: '8' }, { key: '1767261630000', docCount: '3' }] }
  await page.route('**/fixture-api/seqapi/v1/**', route => {
    const path = new URL(route.request().url()).pathname.split('/').pop()
    if (path === 'search') return route.fulfill({ json: { events: [], histogram, partialResponse: true } })
    if (path === 'histogram') {
      refresh++
      if (refresh === 1) return route.fulfill({ json: { histogram: { buckets: [] } } })
      if (refresh === 2) return route.fulfill({ json: { histogram, error: { code: 'ERROR_CODE_PARTIAL_RESPONSE' } } })
      return route.fulfill({ status: 500 })
    }
    return route.fulfill({ json: { fields: [] } })
  })
  await page.goto('/seq?q=event&from=2026-01-01T10:00:00Z&to=2026-01-01T10:05:00Z&histogram=true')
  const partial = page.getByText('Partial total 11', { exact: true })
  await expect(partial).toBeVisible()
  const update = async () => {
    await page.getByRole('button', { name: 'Widget actions' }).click()
    await page.getByRole('menuitem', { name: 'Refresh' }).click()
  }
  await update()
  await expect(page.getByText('Total 0', { exact: true })).toBeVisible()
  await update()
  await expect(partial).toBeVisible()
  await update()
  await expect(page.getByText('Could not load histogram.')).toBeVisible()
  await expect(partial).toHaveCount(0)
  await expect(page.getByText('Total 0', { exact: true })).toHaveCount(0)
})
