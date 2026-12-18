import { expect, test, type Request } from '@playwright/test'

const id = '7f1dc04e-7b6f-4dc5-8ecc-000000000001'
function series(from: string, value: number) {
  const timestamp = Date.parse(from) / 1000 + 10
  return { data: { result: [{ metric: { service: 'api' }, values: [
    { timestamp, value }, { timestamp: timestamp + 1, value: value + 1 },
  ] }] } }
}

test('a second calculation is validated, saved and reopened as part of one named chart', async ({ page }) => {
  const calls: Request[] = []
  await page.route('**/fixture-api/seqapi/v1/**', route => {
    const req = route.request()
    const path = new URL(req.url()).pathname
    if (path.endsWith('/limits')) return route.fulfill({ json: { maxAggregationsPerRequest: 2 } })
    if (path.endsWith('/search')) return route.fulfill({ json: { events: [] } })
    if (path.endsWith('/aggregation_ts')) {
      calls.push(req)
      const { from, aggregations } = req.postDataJSON()
      return route.fulfill({ json: { aggregations: aggregations.map((_: unknown, i: number) => series(from, i + 1)) } })
    }
    return route.fulfill({ json: { fields: ['service', 'host'].map(name => ({ name, type: 'keyword' })) } })
  })
  const config = { field: 'service', fn: 'count', showType: 'linear-chart', bucketRate: '10s' }
  await page.goto('/seq?q=logs&ag=' + encodeURIComponent(JSON.stringify(config)))
  const widget = page.locator('[data-widget-id]')
  await widget.getByRole('button', { name: 'Widget actions' }).click()
  await page.getByRole('menuitem', { name: 'Edit' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Widget name').fill('Traffic')
  await dialog.getByRole('button', { name: 'Add calculation' }).click()
  const second = dialog.getByRole('region', { name: 'Second calculation' })
  await second.getByLabel('Function').click()
  await expect(page.getByRole('option', { name: 'avg', exact: true })).toBeVisible()
  await expect(page.getByRole('option', { name: 'unique', exact: true })).toHaveCount(0)
  await page.getByRole('option', { name: 'count', exact: true }).click()
  await dialog.getByRole('button', { name: 'Preview' }).click()
  await dialog.getByRole('button', { name: 'Save' }).click()
  await expect(second).toBeVisible()
  expect(calls).toHaveLength(1)
  await second.getByPlaceholder('service').fill('host')
  await page.getByRole('option', { name: 'host', exact: true }).click()
  await second.getByPlaceholder('Automatic').fill('1m')
  await dialog.getByRole('button', { name: 'Save' }).click()
  await expect(widget).toContainText('Traffic')
  await expect(widget).toContainText('2. count per 1m (host) · api')
  expect(calls[1].postDataJSON().aggregations.map((ag: { target_bucket_rate: string }) => ag.target_bucket_rate))
    .toEqual(['10s', '1m'])
  const ag = new URL(page.url()).searchParams.getAll('ag')
  expect(ag).toHaveLength(1)
  expect(JSON.parse(ag[0])).toEqual({ ...config, widgetName: 'Traffic', secondary: { field: 'host', fn: 'count', bucketRate: '1m' } })
  await page.reload()
  await expect(widget).toHaveCount(1)
  await expect(widget).toContainText('1. count per 10s (service) · api')
  await expect(widget).toContainText('2. count per 1m (host) · api')
})

test('a saved chart with two server queries repeats with the same layout and no live search', async ({ page }) => {
  const from = '2026-01-01T08:00:00Z'
  const layout = { widgetName: 'Latency', widgetId: 'original', width: 8, height: 380 }
  const calls: string[] = []
  await page.route('**/fixture-api/seqapi/v1/**', route => {
    const path = new URL(route.request().url()).pathname.split('/').at(-1)!
    calls.push(path)
    if (path === 'start') return route.fulfill({ json: { search_id: id.slice(0, -1) + '2' } })
    if (path !== 'fetch') return route.fulfill({ json: { fields: [] } })
    return route.fulfill({ json: {
      status: 'done', expires_at: '2099-01-02T10:00:00Z', meta: JSON.stringify([layout, layout]),
      request: {
        query: 'logs', from, to: '2026-01-01T09:00:00Z', retention: '24h', with_docs: false,
        aggregations: ['avg', 'max'].map(agg_func => ({ field: 'duration', group_by: 'service', agg_func, interval: '1s' })),
      },
      response: { aggregations_ts: [series(from, 1), series(from, 5)] },
    } })
  })
  await page.goto('/seq/delayed-requests/' + id + '?signedIn=1')
  const widget = page.locator('[data-widget-id]')
  await expect(widget).toHaveCount(1)
  await expect(widget).toContainText('Latency')
  await expect(widget).toContainText('2. max (duration) · api')
  await page.getByRole('button', { name: 'New delayed request' }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByRole('button', { name: /Edit aggregation/ })).toHaveCount(1)
  const start = page.waitForRequest('**/async_search/start')
  await dialog.getByRole('button', { name: 'Start request' }).click()
  const body = (await start).postDataJSON()
  expect(body.aggregations.map((item: { agg_func: string }) => item.agg_func)).toEqual(['avg', 'max'])
  expect(JSON.parse(body.meta)).toMatchObject([layout, layout])
  expect(calls.filter(method => ['search', 'aggregation_ts'].includes(method))).toEqual([])
})
