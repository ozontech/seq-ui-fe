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

test('the aggregation menu confirms removal and cancel or Escape preserves data and the link', async ({ page }) => {
  let requests = 0
  await page.route('**/fixture-api/seqapi/v1/**', route => {
    const path = new URL(route.request().url()).pathname.split('/').pop()
    if (path === 'search') return route.fulfill({ json: { events: [] } })
    if (path === 'aggregation') {
      requests++
      return route.fulfill({ json: { aggregations: [{ buckets: [{ key: 'catalog', value: 9 }] }] } })
    }
    return route.fulfill({ json: { fields: [] } })
  })
  const ag = encodeURIComponent(JSON.stringify({ fn: 'count', field: 'service', widgetName: 'Requests per service' }))
  await page.goto('/seq?q=live&ag=' + ag)
  const widget = page.locator('[data-widget-id]')
  await expect(widget).toContainText('catalog')
  const url = page.url()
  const id = await widget.getAttribute('data-widget-id')
  const dialog = page.getByRole('alertdialog', { name: 'Delete aggregation?' })
  for (const action of ['Cancel', 'Escape', 'Delete aggregation']) {
    await widget.getByRole('button', { name: 'Widget actions' }).click()
    await page.getByRole('menuitem', { name: 'Delete', exact: true }).click()
    await expect(dialog).toContainText('Requests per service')
    await expect(widget).toHaveAttribute('data-widget-id', id!)
    await expect(page).toHaveURL(url)
    if (action === 'Escape') await page.keyboard.press('Escape')
    else await dialog.getByRole('button', { name: action }).click()
    await expect(dialog).toHaveCount(0)
    if (action !== 'Delete aggregation') {
      await expect(widget).toContainText('catalog')
      await expect(page).toHaveURL(url)
    }
  }
  await expect(widget).toHaveCount(0)
  await expect.poll(() => new URL(page.url()).searchParams.has('ag')).toBe(false)
  expect(requests).toBe(1)
})
