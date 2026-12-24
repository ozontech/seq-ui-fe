import { expect, test } from '@playwright/test'

for (const endpoint of ['aggregation', 'aggregation_ts']) {
  test(endpoint + ' warns on partial data and retries just this widget with the applied range', async ({ page }) => {
    const linear = endpoint === 'aggregation_ts'
    const requests: unknown[] = []
    let searches = 0
    await page.route('**/fixture-api/seqapi/v1/**', route => {
      const request = route.request()
      const path = new URL(request.url()).pathname.split('/').at(-1)
      if (path === 'search') {
        searches++
        return route.fulfill({ json: { events: [] } })
      }
      if (path === 'limits') return route.fulfill({ json: { maxSearchLimit: 100 } })
      if (path !== endpoint) return route.fulfill({ json: { fields: [] } })

      const body = request.postDataJSON()
      requests.push(body)
      const first = requests.length === 1
      const service = first ? 'partial-api' : 'complete-api'
      const timestamp = Math.floor(Date.parse(body.from) / 1000) + 1
      const values = [{ timestamp, value: 3 }, { timestamp: timestamp + 1, value: 7 }]
      const item = linear
        ? { data: { result: [{ metric: { service }, values }] } }
        : { buckets: [{ key: service, value: 3 }] }
      const diagnostic = linear
        ? { error: { code: 'ERROR_CODE_PARTIAL_RESPONSE', message: 'One shard timed out.' } }
        : { partialResponse: true }
      return route.fulfill({ json: {
        aggregations: [item], ...first ? diagnostic : { error: { code: 'ERROR_CODE_NO' } },
      } })
    })
    const ag = JSON.stringify({ fn: 'count', field: 'service', showType: linear ? 'linear-chart' : 'table' })
    await page.goto('/seq?q=applied&ag=' + encodeURIComponent(ag))
    const widget = page.locator('[data-widget-id]')
    const warning = widget.getByRole('status')
    await expect(warning).toContainText(linear ? 'One shard timed out.' : 'Partial results.')
    await expect(widget.getByText('partial-api', { exact: true })).toBeVisible()
    if (linear) await expect(widget.locator('canvas').first()).toBeVisible()

    const editor = page.locator('.cm-content')
    await editor.press('ControlOrMeta+a')
    await page.keyboard.insertText('draft')
    await warning.getByRole('button', { name: 'Retry' }).click()
    await expect(widget.getByText('complete-api', { exact: true })).toBeVisible()
    await expect(warning).toHaveCount(0)
    await expect(editor).toHaveText('draft')
    expect(searches).toBe(1)
    expect(requests).toHaveLength(2)
    expect(requests[0]).toMatchObject({ query: 'applied' })
    expect(requests[1]).toEqual(requests[0])
  })
}
