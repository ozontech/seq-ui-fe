import { readFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'

const api = '**/fixture-api/seqapi/v1/**'
const widgetPath = (showType: string) => '/seq?q=live&from=30&ag=' +
  encodeURIComponent(JSON.stringify({ fn: 'count', field: 'service', showType }))

async function download(page: Page, format: 'CSV' | 'JSON') {
  await page.getByRole('button', { name: 'Widget actions' }).click()
  const downloaded = page.waitForEvent('download')
  await page.getByRole('menuitem', { name: 'Download ' + format }).click()
  const file = await downloaded
  expect(file.suggestedFilename().endsWith('.' + format.toLowerCase())).toBe(true)
  return readFile(await file.path(), 'utf8')
}

async function widgetData(page: Page, seriesCount = 2) {
  const calls: string[] = []
  await page.route(api, route => {
    const path = new URL(route.request().url()).pathname.split('/').at(-1)!
    if (path === 'search') return route.fulfill({ json: { events: [] } })
    if (path === 'limits') return route.fulfill({ json: { maxSearchLimit: 100 } })
    if (path === 'aggregation_ts') {
      calls.push(path)
      const timestamp = Math.floor(Date.parse(route.request().postDataJSON().from) / 1000) + 1
      const result = Array.from({ length: seriesCount }, (_, i) => ({
        metric: { service: 'series-' + i }, values: [{ timestamp, value: i + 1 }, { timestamp: timestamp + 1, value: i + 2 }],
      }))
      return route.fulfill({ json: { aggregations: [{ data: { result } }] } })
    }
    if (path === 'aggregation') {
      calls.push(path)
      const small = Array.from({ length: 20 }, (_, i) => ({ key: 'small-' + i, value: 1 }))
      return route.fulfill({ json: { aggregations: [{ buckets: [{ key: 'main', value: 80 }, ...small] }] } })
    }
    return route.fulfill({ json: { fields: [] } })
  })
  return calls
}

test('a limited chart can reveal every series and its JSON includes even hidden series', async ({ page }) => {
  const calls = await widgetData(page, 1001)
  await page.goto(widgetPath('linear-chart'))
  await expect(page.getByText('Showing 1000 of 1001 series')).toBeVisible()
  const rows = JSON.parse(await download(page, 'JSON'))
  expect(rows).toHaveLength(1001)
  expect(rows[1000]).toMatchObject({ name: 'series-1000', result: [{ value: 1001 }, { value: 1002 }] })
  await page.getByRole('button', { name: 'Show all series' }).click()
  await expect(page.getByText('Showing 1001 of 1001 series')).toBeVisible()
  await page.getByRole('button', { name: 'Show first 1000' }).click()
  await expect(page.getByText('Showing 1000 of 1001 series')).toBeVisible()
  expect(calls).toEqual(['aggregation_ts'])
})

test('linear modes share one result and keep the chart and legend visible', async ({ page }) => {
  const calls = await widgetData(page)
  await page.goto(widgetPath('linear-chart'))
  const mode = page.getByRole('combobox', { name: 'Chart mode' })
  await expect(mode).toHaveText('Linear')
  for (const label of ['Linear with fill', 'Linear with average', 'Linear']) {
    await mode.click()
    await page.getByRole('option', { name: label, exact: true }).click()
    await expect(mode).toHaveText(label)
    await expect(page.locator('[data-widget-id] canvas').first()).toBeVisible()
    await expect(page.getByText('series-1', { exact: true })).toBeVisible()
  }
  expect(calls).toEqual(['aggregation_ts'])
})

test('other opens from the pie and legend, returns to the original chart and exports all raw buckets', async ({ page }) => {
  const calls = await widgetData(page)
  await page.goto(widgetPath('chart'))
  const other = page.getByRole('button', { name: 'Show other segments' })
  const back = page.getByRole('button', { name: 'Back to all segments' })
  await expect(other).toContainText('20')
  const canvas = page.locator('[data-widget-id] canvas')
  await canvas.scrollIntoViewIfNeeded()
  const { width, height } = (await canvas.boundingBox())!
  // The last 20% of the circle is immediately to the left of twelve o'clock.
  const position = { x: width / 2 - Math.min(width, height) * 0.15, y: height * 0.3 }
  await expect(async () => {
    await canvas.hover({ position })
    await expect(canvas).toHaveCSS('cursor', 'pointer', { timeout: 500 })
  }).toPass({ timeout: 6000 })
  await canvas.click({ position })
  await expect(page.getByText('small-0', { exact: true })).toBeVisible()
  await back.click()
  await expect(page.getByText('main', { exact: true })).toBeVisible()
  await other.click()
  await expect(page.getByText('small-19', { exact: true })).toBeVisible()
  const csv = await download(page, 'CSV')
  expect(csv.split('\r\n')).toHaveLength(22)
  expect(csv).toContain('main,80')
  expect(csv).toContain('small-19,1')
  await back.click()
  await expect(other).toContainText('20')
  expect(calls).toEqual(['aggregation'])
})
