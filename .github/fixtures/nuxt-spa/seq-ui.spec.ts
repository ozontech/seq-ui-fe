import { expect, test, type Page, type Request, type Route } from '@playwright/test'

const event = {
  id: 'event-1',
  time: '2026-01-01T10:00:00Z',
  data: { message: 'Fixture log', trace_id: 'trace-1' },
}

test.beforeEach(async ({ context }) => {
  await context.route('**/fixture-api/seqapi/v1/**', async (route) => {
    const endpoint = new URL(route.request().url()).pathname.split('/').at(-1)
    switch (endpoint) {
      case 'search':
        return route.fulfill({ json: { events: [event], total: '1' } })
      case event.id:
        return route.fulfill({ json: { event } })
      case 'event-2':
        return route.fulfill({ json: { event: { ...event, id: endpoint, data: { message: 'Second log' } } } })
      case 'empty':
        return route.fulfill({ json: {} })
      case 'limits':
        return route.fulfill({ json: { maxSearchLimit: 100, maxExportLimit: 100000, maxAggregationsPerRequest: 5 } })
      case 'fields':
      case 'pinned':
        return route.fulfill({ json: { fields: [] } })
      case 'histogram':
        return route.fulfill({ json: { histogram: { buckets: [] } } })
      default:
        return route.fulfill({ status: 404 })
    }
  })
})

test('search expands a log and opens its permalink under the host prefix', async ({ page }) => {
  const searches: Request[] = []
  page.on('request', (request) => {
    if (request.url().endsWith('/seqapi/v1/search')) searches.push(request)
  })
  await page.goto('/seq?q=fixture')

  await page.getByText('Fixture log', { exact: true }).click()
  expect(searches.map(request => request.postDataJSON().query)).toEqual(['fixture'])
  expect(searches[0].headers()['x-seq-fixture']).toBe('host')
  await expect(page.getByRole('link', { name: 'trace-1' })).toHaveAttribute('href', '/traces/trace-1')

  const popup = page.waitForEvent('popup')
  await page.getByRole('button', { name: 'Open in new tab' }).click()
  await expect(await popup).toHaveURL(/\/seq\/logs\/event-1$/)
})

test('expanded field actions edit only the draft and preserve the host field renderer', async ({ page }) => {
  const queries: string[] = []
  page.on('request', request => {
    if (request.url().endsWith('/search')) queries.push(request.postDataJSON().query)
  })
  await page.route('**/seqapi/v1/fields', route => route.fulfill({
    json: { fields: [{ name: 'trace_id', type: 'keyword' }] },
  }))
  await page.goto('/seq?q=applied#keep')
  await page.getByText('Fixture log', { exact: true }).click()
  const editor = page.locator('.cm-content')
  await editor.press('ControlOrMeta+a')
  await page.keyboard.insertText('alpha OR beta')
  await page.getByRole('button', { name: 'Actions for trace_id' }).click()
  await page.getByRole('menuitem', { name: 'Add trace_id to query' }).click()
  await expect(editor).toHaveText('(alpha OR beta) AND trace_id:"trace-1"')
  await page.getByRole('button', { name: 'Clear query' }).click()
  await page.getByRole('button', { name: 'Actions for trace_id' }).press('Enter')
  await page.getByRole('menuitem', { name: 'Exclude trace_id from query' }).press('Enter')
  await expect(editor).toHaveText('NOT trace_id:"trace-1"')
  await expect(page.getByRole('link', { name: 'trace-1' })).toHaveAttribute('href', '/traces/trace-1')
  await expect(page).toHaveURL(/\/seq\?q=applied#keep$/)
  expect(queries).toEqual(['applied'])
  await editor.press('Enter')
  await expect.poll(() => queries).toEqual(['applied', 'NOT trace_id:"trace-1"'])
})

test('pinned fields retain zero and false and only known fields offer query actions', async ({ page }) => {
  const fields = [{ name: 'http.status', type: 'keyword' }, { name: 'cached', type: 'keyword' }]
  await page.route('**/seqapi/v1/fields', route => route.fulfill({ json: { fields } }))
  await page.route('**/seqapi/v1/fields/pinned', route => route.fulfill({ json: { fields } }))
  await page.route('**/seqapi/v1/search', route => route.fulfill({
    json: { events: [{ ...event, data: { ...event.data, 'http.status': 0, cached: false } }] },
  }))
  await page.goto('/seq?q=')
  await page.getByText('Fixture log', { exact: true }).click()
  await expect(page.getByText('false', { exact: true })).toHaveCount(2)
  const status = page.getByRole('button', { name: 'Actions for http.status' })
  await expect(status).toHaveCount(2)
  await page.getByRole('button', { name: 'Actions for trace_id' }).click()
  await expect(page.getByRole('menuitem', { name: 'Add trace_id to query' })).toHaveCount(0)
  await page.keyboard.press('Escape')
  await status.first().click()
  await page.getByRole('menuitem', { name: 'Add http.status to query' }).click()
  await page.getByRole('button', { name: 'Actions for cached' }).first().click()
  await page.getByRole('menuitem', { name: 'Exclude cached from query' }).click()
  await expect(page.locator('.cm-content')).toHaveText('http.status:"0" AND NOT cached:"false"')
})

test('compare uses loaded rows, preserves the draft and restores the pair from its link', async ({ page }) => {
  const requests: string[] = []
  page.on('request', request => {
    const path = new URL(request.url()).pathname
    if (path.endsWith('/search') || path.includes('/events/')) requests.push(path.split('/').pop()!)
  })
  await page.route('**/seqapi/v1/search', route => route.fulfill({
    json: { events: [event, { ...event, id: 'event-2', data: { message: 'Second log' } }] },
  }))
  await page.goto('/seq?q=applied&env=test#keep')
  const editor = page.locator('.cm-content')
  await editor.press('ControlOrMeta+a')
  await page.keyboard.insertText('draft')
  const first = page.getByRole('button', { name: 'Compare event-1' })
  await first.click()
  await expect(first).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByRole('button', { name: 'Open in new tab' })).toHaveCount(0)
  await page.getByRole('button', { name: 'Compare event-2' }).press('Enter')
  const dialog = page.getByRole('dialog', { name: 'Compare logs' })
  await expect(dialog).toContainText('Only in first')
  await expect(dialog).toContainText('Changed')
  await expect(page).toHaveURL(url => url.searchParams.get('compare') === 'event-1,event-2')
  await dialog.getByRole('button', { name: 'Close comparison' }).click()
  await expect(editor).toHaveText('draft')
  await expect(first).toHaveAttribute('aria-pressed', 'true')
  await page.getByRole('button', { name: 'Compare logs', exact: true }).click()
  await expect(dialog).toBeVisible()
  expect(requests).toEqual(['search'])
  await page.reload()
  await expect(dialog.locator('tbody')).toContainText('Second log')
  await expect(dialog.locator('tbody')).toContainText('Fixture log')
  await dialog.getByRole('button', { name: 'Clear comparison' }).click()
  await expect(page).toHaveURL(/\/seq\?q=applied&env=test#keep$/)
  await expect(first).toHaveAttribute('aria-pressed', 'false')
  expect(requests.sort()).toEqual(['event-1', 'event-2', 'search', 'search'])
})

test('compare-only link keeps each opaque ID in a single path segment', async ({ page }) => {
  const id = 'evt/1+x=,part'
  const encoded = encodeURIComponent(id)
  await page.route(url => url.pathname.endsWith('/events/' + encoded), route =>
    route.fulfill({ json: { event: { ...event, id, data: { message: 'Opaque ID' } } } }))
  await page.goto(`/seq?compare=event-1&compare=${encoded}`)
  const dialog = page.getByRole('dialog', { name: 'Compare logs' })
  await expect(dialog.locator('tbody')).toContainText('Opaque ID')
  await expect(dialog.locator('tbody')).toContainText('Fixture log')
  await expect(dialog.locator('thead')).toContainText(id)
})

test('compare-only link retries a missing log without executing a search', async ({ page }) => {
  const calls: string[] = []
  page.on('request', request => {
    const path = new URL(request.url()).pathname
    if (path.endsWith('/search') || path.includes('/events/')) calls.push(path.split('/').pop()!)
  })
  await page.route('**/events/event-2', route => route.fulfill({ status: 404 }), { times: 1 })
  await page.goto('/seq?compare=event-1,event-2')
  const dialog = page.getByRole('dialog', { name: 'Compare logs' })
  await expect(dialog).toContainText('Fixture log')
  await expect(dialog).toContainText('Log not found.')
  await dialog.getByRole('button', { name: 'Retry event-2' }).click()
  await expect(dialog.locator('tbody')).toContainText('Second log')
  await dialog.getByRole('button', { name: 'Clear comparison' }).click()
  await expect(page).toHaveURL(/\/seq$/)
  await expect(page.getByRole('heading', { name: 'Search logs' })).toBeVisible()
  expect(calls.sort()).toEqual(['event-1', 'event-2', 'event-2'])
})

test('surrounding logs constrain both OR branches in the submitted search', async ({ page, context }) => {
  const searches: Request[] = []
  await context.route('**/seqapi/v1/search', route => {
    searches.push(route.request())
    const row = { ...event, data: { ...event.data, service: 'api', level: '3' } }
    return route.fulfill({ json: { events: [row], total: '1' } })
  })
  await page.goto('/seq?q=level:3%20OR%20level:4&env=test')
  await page.getByText('Fixture log', { exact: true }).click()
  await page.getByText('Show surrounding messages', { exact: true }).click()
  const popup = page.waitForEvent('popup')
  await page.getByText('5 seconds', { exact: true }).click()
  const logs = await popup
  await expect(logs.getByText('Fixture log', { exact: true })).toBeVisible()
  expect(searches).toHaveLength(2)
  expect(searches[1].postDataJSON()).toMatchObject({
    query: '(level:3 OR level:4) AND service:"api"',
    from: '2026-01-01T09:59:55.000Z', to: '2026-01-01T10:00:05.000Z',
  })
})

test('surrounding a log without a service executes an empty query under the host prefix', async ({ page }) => {
  await page.goto('/seq/logs/event-1?env=test&page=8&order=asc')
  await page.getByText('Show surrounding messages', { exact: true }).click()
  const popup = page.waitForEvent('popup')
  await page.getByText('5 seconds', { exact: true }).click()
  const logs = await popup
  await expect(logs.getByText('Fixture log', { exact: true })).toBeVisible()
  const url = new URL(logs.url())
  expect(url.pathname).toBe('/seq')
  expect(url.searchParams.has('page')).toBe(false)
  expect(url.searchParams.has('order')).toBe(false)
  expect(Object.fromEntries(url.searchParams)).toMatchObject({
    env: 'test', q: '', from: '2026-01-01T09:59:55.000Z', to: '2026-01-01T10:00:05.000Z',
  })
})

test('a direct log URL renders the host field and preserves the default fields', async ({ page }) => {
  const requests: string[] = []
  page.on('request', (request) => {
    const path = new URL(request.url()).pathname
    if (path.endsWith('/search') || path.includes('/events/')) requests.push(path)
  })
  await page.goto('/seq/logs/event-1')

  await expect(page.getByRole('link', { name: 'trace-1' })).toHaveAttribute('href', '/traces/trace-1')
  await expect(page.getByText('Fixture log', { exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Add trace_id to query' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Actions for trace_id' })).toHaveCount(0)
  expect(requests).toEqual(['/fixture-api/seqapi/v1/events/event-1'])
})

test('changing the log ID updates the same page and supports browser history', async ({ page }) => {
  await page.goto('/seq/logs/event-1')
  const first = page.getByText('Fixture log', { exact: true })
  const second = page.getByText('Second log', { exact: true })
  await expect(first).toBeVisible()
  await page.getByRole('link', { name: 'Next log' }).click()
  await expect(second).toBeVisible()
  await expect(first).toHaveCount(0)
  await page.goBack()
  await expect(first).toBeVisible()
  await expect(second).toHaveCount(0)
})

test('navigating away cancels the pending event request', async ({ page }) => {
  const pending = page.waitForRequest('**/events/event-1')
  await page.route('**/events/event-1', () => { /* Keep the first request pending. */ })
  await page.goto('/seq/logs/event-1')
  const request = await pending
  await expect(page.getByRole('status')).toContainText('Loading log')
  await expect(page.locator('[data-slot=skeleton]').first()).toBeVisible()
  const cancelled = page.waitForEvent('requestfailed', failed => failed === request)
  await page.getByRole('link', { name: 'Next log' }).click()
  await cancelled
  await expect(page.getByText('Second log', { exact: true })).toBeVisible()
  await expect(page.getByRole('alert')).toHaveCount(0)
})

for (const id of ['missing', 'empty']) {
  test(`shows NotFound for ${id} events`, async ({ page }) => {
    await page.goto(`/seq/logs/${id}`)
    await expect(page.getByText('Log not found', { exact: false })).toBeVisible()
  })
}

test('a failed log request can be retried without navigating away', async ({ page }) => {
  await page.route('**/events/event-1', route => route.abort('failed'), { times: 1 })
  await page.goto('/seq/logs/event-1')
  await expect(page.getByRole('alert')).toContainText('Could not load log')
  await page.getByRole('button', { name: 'Retry' }).click()
  await expect(page.getByText('Fixture log', { exact: true })).toBeVisible()
  await expect(page.getByRole('alert')).toHaveCount(0)
})

test('host changes invalidate the run and replay the applied query with the new client', async ({ page }) => {
  const calls: Request[] = []
  page.on('request', request => {
    if (request.url().endsWith('/search')) calls.push(request)
  })
  await page.route('**/second-api/seqapi/v1/limits', route => route.fulfill({ json: { maxSearchLimit: 37 } }))
  await page.route('**/second-api/seqapi/v1/search', route => route.fulfill({
    json: { events: [{ ...event, data: { message: 'Second source' } }] },
  }))
  await page.goto('/seq?q=applied')
  await expect(page.getByText('Fixture log', { exact: true })).toBeVisible()
  const editor = page.locator('.cm-content')
  await editor.press('ControlOrMeta+a')
  await page.keyboard.insertText('draft')
  const pending = page.waitForRequest('**/fixture-api/seqapi/v1/search')
  await page.route('**/fixture-api/seqapi/v1/search', () => { /* Wait for the next context. */ })
  await page.getByRole('button', { name: 'Switch user' }).click()
  const request = await pending
  await expect(page.getByText('Fixture log', { exact: true })).toHaveCount(0)
  const cancelled = page.waitForEvent('requestfailed', failed => failed === request)
  await page.getByRole('button', { name: 'Switch source' }).click()
  await cancelled
  await expect(page.getByText('Second source')).toBeVisible()
  await expect(editor).toHaveText('draft')
  expect(calls.map(call => call.postDataJSON().query)).toEqual(['applied', 'applied', 'applied'])
  expect(calls.map(call => call.postDataJSON().limit)).toEqual([100, 100, 37])
  await expect(page.getByRole('alert')).toHaveCount(0)
})

test('late success and failure from an uncancellable host cannot overwrite newer rows or loading state', async ({ page }) => {
  const held: Route[] = []
  await page.route('**/seqapi/v1/search', route => { held.push(route) })
  await page.goto('/seq?q=slow&ignoreAbort')
  const editor = page.locator('.cm-content')
  const enter = async (value: string) => {
    await editor.press('ControlOrMeta+a')
    await page.keyboard.insertText(value)
    await editor.press('Enter')
  }
  await expect.poll(() => held.length).toBe(1)
  await enter('fast')
  await expect.poll(() => held.length).toBe(2)
  await held[1].fulfill({ json: { events: [event] } })
  await expect(page.getByText('Fixture log', { exact: true })).toBeVisible()
  const stale = page.waitForEvent('requestfinished', request => request === held[0].request())
  await held[0].fulfill({ json: { events: [{ ...event, data: { message: 'Stale' } }] } })
  await stale
  await expect(page.getByText('Fixture log', { exact: true })).toBeVisible()
  await expect(page.getByText('Stale', { exact: true })).toHaveCount(0)
  const sort = page.locator('thead svg.cursor-pointer').first()
  await sort.click()
  await expect.poll(() => held.length).toBe(3)
  await sort.click()
  await expect.poll(() => held.length).toBe(4)
  const failed = page.waitForEvent('requestfailed', request => request === held[2].request())
  await held[2].abort('failed')
  await failed
  await expect(page.getByRole('status')).toContainText('Loading logs')
  await expect(page.getByRole('alert')).toHaveCount(0)
  await held[3].fulfill({ json: { events: [event] } })
  await expect(page.getByText('Fixture log', { exact: true })).toBeVisible()
  await expect(page.getByText('Stale', { exact: true })).toHaveCount(0)
  expect(held.slice(1).map(route => route.request().postDataJSON().order)).toEqual(['desc', 'asc', 'desc'])
})

test('leaving search cancels the active aggregation and drops queued groups', async ({ page }) => {
  const calls: Request[] = []
  const ag = (field: string) => encodeURIComponent(JSON.stringify({ field, fn: 'count', query: field }))
  await page.route('**/seqapi/v1/aggregation', route => { calls.push(route.request()) })
  await page.goto(`/seq?q=first&ag=${ag('first')}&ag=${ag('queued')}`)
  await expect.poll(() => calls.length).toBe(1)
  const cancelled = page.waitForEvent('requestfailed', failed => failed === calls[0])
  await page.getByRole('link', { name: 'Next log' }).click()
  await cancelled
  await expect(page.getByText('Second log', { exact: true })).toBeVisible()
  expect(calls.map(call => call.postDataJSON().query)).toEqual(['first'])
})

test('a host can reorder and dispose independent searches without sharing drafts, requests or columns', async ({ page }) => {
  const calls: Request[] = []
  let limits = 0
  await page.route('**/seqapi/v1/limits', route => {
    limits++
    return route.fulfill({ json: { maxSearchLimit: 37 } })
  })
  await page.route('**/seqapi/v1/search', route => {
    calls.push(route.request())
    const { query } = route.request().postDataJSON()
    if (query === 'from-host') return
    return route.fulfill({ json: { events: [{ ...event, data: { message: 'row ' + query } }] } })
  })
  await page.goto('/blocks?q=unrelated#keep')
  const alpha = page.getByRole('region', { name: 'alpha OR beta' })
  const gamma = page.getByRole('region', { name: 'gamma' })
  await expect(alpha.getByText('row alpha OR beta')).toBeVisible()
  await expect(gamma.getByText('row gamma')).toBeVisible()
  await expect(page.locator('[data-host-pagination="scroll"]')).toHaveCount(2)
  expect(limits).toBe(1)
  expect(calls.map(call => call.postDataJSON().limit)).toEqual([37, 37])
  const durations = calls.map(call => {
    const { query, from, to } = call.postDataJSON()
    return [query, Date.parse(to) - Date.parse(from)]
  })
  expect(Object.fromEntries(durations)).toEqual({ 'alpha OR beta': 600000, gamma: 60000 })

  await alpha.getByText('Exclude field').click()
  await alpha.getByText('Toggle trace').click()
  await page.getByText('Reverse blocks').click()
  await expect(alpha.locator('.cm-content')).toHaveText('(alpha OR beta) AND NOT service:"a\\"b\\nc"')
  await expect(gamma.locator('.cm-content')).toHaveText('gamma')
  await expect(alpha.locator('output')).toHaveText('trace_id')
  await expect(gamma.locator('output')).toBeEmpty()
  expect(calls).toHaveLength(2)

  const pending = page.waitForRequest(request =>
    request.url().endsWith('/search') && request.postDataJSON().query === 'from-host')
  await gamma.getByText('Run preset').click()
  const request = await pending
  const cancelled = page.waitForEvent('requestfailed', failed => failed === request)
  await page.getByText('Remove first').click()
  await cancelled
  await expect(gamma).toHaveCount(0)
  await expect(alpha.getByText('row alpha OR beta')).toBeVisible()
  await expect(page).toHaveURL(/\/blocks\?q=unrelated#keep$/)
  expect(calls).toHaveLength(3)
})

test.describe('log search', () => {
  function trackSearches(page: Page) {
    const searches: Request[] = []
    page.on('request', request => {
      if (request.url().endsWith('/search')) searches.push(request)
    })
    return searches
  }

  const start = 'Search logs'
  const result = (query: string) => `Result for [${query}]`

  test.beforeEach(async ({ page }) => {
    await page.route('**/seqapi/v1/search', route => {
      const { query } = route.request().postDataJSON()
      const data = { message: result(query) }
      return route.fulfill({ json: { events: [{ ...event, data }], total: '1' } })
    })
  })

  test('metadata and rows share a pending limit and only the latest run starts', async ({ page }) => {
    const searches = trackSearches(page)
    const limits: Route[] = []
    await page.route('**/seqapi/v1/limits', route => { limits.push(route) })
    await page.goto('/seq?q=old')
    await expect.poll(() => limits.length).toBe(1)
    const editor = page.locator('.cm-content')
    await editor.press('ControlOrMeta+a')
    await page.keyboard.insertText('new')
    await editor.press('Enter')
    await expect(page).toHaveURL(/[?&]q=new/)
    expect(searches).toHaveLength(0)
    await limits[0].fulfill({ json: { maxSearchLimit: 37 } })
    await expect(page.getByText(result('new'), { exact: true })).toBeVisible()
    await page.locator('thead svg.cursor-pointer').first().click()
    await expect.poll(() => searches.length).toBe(2)
    expect(limits).toHaveLength(1)
    for (const request of searches) expect(request.postDataJSON()).toMatchObject({ query: 'new', limit: 37 })
  })

  test('a failed limits request uses 100 until a new run', async ({ page }) => {
    const searches = trackSearches(page)
    let calls = 0
    await page.route('**/seqapi/v1/limits', route => ++calls === 1
      ? route.fulfill({ status: 503 })
      : route.fulfill({ json: { maxSearchLimit: 37 } }))
    await page.goto('/seq?q=fallback')
    await expect(page.getByText(result('fallback'), { exact: true })).toBeVisible()
    await page.locator('thead svg.cursor-pointer').first().click()
    await expect.poll(() => searches.length).toBe(2)
    await page.locator('.cm-content').press('Enter')
    await expect.poll(() => searches.length).toBe(3)
    expect(searches.map(request => request.postDataJSON().limit)).toEqual([100, 100, 37])
    expect(calls).toBe(2)
  })

  test('extra columns survive a reload without starting another search on selection', async ({ page }) => {
    const searches = trackSearches(page)
    await page.route('**/seqapi/v1/fields', route => route.fulfill({
      json: { fields: [{ name: 'trace.id', type: 'keyword' }] },
    }))
    await page.goto('/seq?q=columns')
    await expect(page.getByText(result('columns'))).toBeVisible()
    const field = page.locator('thead').getByText('trace.id', { exact: true })
    await expect(field).toHaveCount(0)
    await page.getByRole('button', { name: 'Select columns' }).click()
    await page.getByText('trace.id', { exact: true }).click()
    await page.keyboard.press('Escape')
    await expect(field).toBeVisible()
    expect(searches).toHaveLength(1)
    await page.reload()
    await expect(field).toBeVisible()
    expect(searches).toHaveLength(2)
  })

  test('field menu adds and reorders extra columns without changing the open search', async ({ page }) => {
    const searches = trackSearches(page)
    // The row also carries an unindexed field absent from the fields endpoint.
    const fields = [{ name: 'http.status', type: 'keyword' }]
    await page.route('**/seqapi/v1/fields', route => route.fulfill({ json: { fields } }))
    await page.route('**/seqapi/v1/search', route => route.fulfill({
      json: { events: [{ ...event, data: { ...event.data, 'http.status': 0, cached: false } }] },
    }))
    await page.goto('/seq?q=columns#keep')
    await page.getByText('Fixture log', { exact: true }).click()
    const open = (key: string) => page.getByRole('button', { name: 'Actions for ' + key, exact: true }).click()
    const headers = page.locator('thead th').filter({ hasText: /^(http\.status|cached)$/ })
    const add = page.getByRole('menuitem', { name: 'Add to table' })
    await open('http.status')
    await add.click()
    await expect(headers).toHaveText(['http.status'])
    await open('cached')
    await expect(page.getByRole('menuitem', { name: 'Show top values' })).toHaveCount(0)
    await add.click()
    await expect(headers).toHaveText(['cached', 'http.status'])
    await open('http.status')
    await page.getByRole('menuitem', { name: 'Move column to start' }).click()
    await expect(headers).toHaveText(['http.status', 'cached'])
    await open('http.status')
    await expect(page.getByRole('menuitem', { name: 'Already first extra column' })).toBeDisabled()
    await page.keyboard.press('Escape')
    await expect(page.getByRole('button', { name: 'Actions for _id' })).toHaveCount(0)
    const row = page.locator('tbody tr').first()
    await expect(row.getByText('0', { exact: true })).toBeVisible()
    await expect(row.getByText('false', { exact: true })).toBeVisible()
    await expect(page.getByRole('link', { name: 'trace-1' })).toBeVisible()
    await expect(page).toHaveURL(url => url.searchParams.get('q') === 'columns' &&
      url.searchParams.get('columns') === 'http.status,cached' && url.hash === '#keep')
    expect(searches).toHaveLength(1)
    await page.reload()
    await expect(headers).toHaveText(['http.status', 'cached'])
  })

  test('clearing the draft returns focus and only Enter replaces the applied search', async ({ page }) => {
    const searches = trackSearches(page)
    await page.goto('/seq?q=applied&from=900&to=60')
    await expect(page.getByText(result('applied'))).toBeVisible()
    const url = page.url()
    const editor = page.locator('.cm-content')
    const clear = page.getByRole('button', { name: 'Clear query' })
    await clear.press('Space')
    await expect(editor).toBeFocused()
    await expect(clear).toHaveCount(0)
    await expect(page).toHaveURL(url)
    await expect(page.getByText(result('applied'))).toBeVisible()
    expect(searches).toHaveLength(1)
    await page.keyboard.press('Enter')
    await expect(page.getByText(result(''))).toBeVisible()
    expect(searches.map(request => request.postDataJSON().query)).toEqual(['applied', ''])
    expect(Object.fromEntries(new URL(page.url()).searchParams)).toMatchObject({ q: '', from: '900', to: '60' })
  })

  test('empty Enter, draft, repeat, back and forward use one history entry per search', async ({ page }) => {
    const queries: string[] = []
    page.on('request', request => {
      if (request.url().endsWith('/search')) queries.push(request.postDataJSON().query)
    })
    await page.goto('/seq?env=test#keep')
    const editor = page.locator('.cm-content')
    const idle = page.getByRole('heading', { name: start })
    const button = page.getByRole('button', { name: 'Search', exact: true })
    await expect(idle).toBeVisible()
    await expect(page.getByText('No results.')).toHaveCount(0)
    expect(queries).toEqual([])

    await editor.press('Enter')
    await expect(page.getByText(result(''))).toBeVisible()
    await expect(page).toHaveURL(/\/seq\?env=test&q=#keep$/)
    await editor.pressSequentially('alpha')
    await expect(editor).toHaveText('alpha')
    await expect(page).toHaveURL(/\/seq\?env=test&q=#keep$/)
    await expect(page.getByText(result(''))).toBeVisible()
    expect(queries).toEqual([''])

    await button.click()
    await expect(page.getByText(result('alpha'))).toBeVisible()
    await expect(page).toHaveURL(/\/seq\?env=test&q=alpha#keep$/)
    await button.click()
    await expect.poll(() => queries.length).toBe(3)
    await expect(page.getByText(result('alpha'))).toBeVisible()
    await page.goBack()
    await expect(page.getByText(result(''))).toBeVisible()
    await expect(editor).not.toContainText('alpha')
    await page.goBack()
    await expect(idle).toBeVisible()
    await page.goForward()
    await expect(page.getByText(result(''))).toBeVisible()
    await page.goForward()
    await expect(editor).toHaveText('alpha')
    await expect(page.getByText(result('alpha'))).toBeVisible()
    expect(queries).toEqual(['', 'alpha', 'alpha', '', '', 'alpha'])
  })

  test('the range prepares the first search and submits the draft after that', async ({ page }) => {
    const searches = trackSearches(page)
    await page.goto('/seq')
    const editor = page.locator('.cm-content')
    await page.getByRole('button', { name: 'Last 5 minutes', expanded: false }).click()
    await page.getByText('Last 15 minutes', { exact: true }).click()
    await page.getByRole('button', { name: 'Submit' }).click()
    await expect(page.getByRole('heading', { name: start })).toBeVisible()
    await expect(page).toHaveURL(/\/seq$/)
    expect(searches).toHaveLength(0)
    await editor.pressSequentially('one')
    await editor.press('Enter')
    await expect(page.getByText(result('one'))).toBeVisible()
    const first = searches[0].postDataJSON()
    expect(Date.parse(first.to) - Date.parse(first.from)).toBe(900000)
    await editor.press('ControlOrMeta+a')
    await page.keyboard.insertText('two')
    await page.getByRole('button', { name: 'Last 15 minutes', expanded: false }).click()
    await page.getByText('Last hour', { exact: true }).click()
    await page.getByRole('button', { name: 'Submit' }).click()
    await expect(page.getByText(result('two'))).toBeVisible()
    await expect(page).toHaveURL(/q=two&from=3600$/)
    await page.goBack()
    await expect(editor).toHaveText('one')
    await expect(page.getByRole('button', { name: 'Last 15 minutes', expanded: false })).toBeVisible()
    await expect(page.getByText(result('one'))).toBeVisible()
    expect(searches.map(request => request.postDataJSON().query)).toEqual(['one', 'two', 'one'])
  })

  test('legacy widget links start once and ignore invalid aggregation records', async ({ page }) => {
    const searches = trackSearches(page)
    await page.goto('/seq?ag=bad&ag=null&histogram=false')
    await expect(page.getByRole('heading', { name: start })).toBeVisible()
    expect(searches).toHaveLength(0)
    await page.goto('/seq?histogram=true')
    await expect(page.getByText(result(''))).toBeVisible()
    expect(searches[0].postDataJSON().histogram.interval).toBeTruthy()

    const ag = encodeURIComponent(JSON.stringify({ field: 'message', fn: 'count' }))
    const aggregation = page.waitForRequest('**/seqapi/v1/aggregation')
    await page.route('**/seqapi/v1/aggregation', route => route.fulfill({ json: { aggregations: [{ buckets: [] }] } }))
    await page.goto(`/seq?ag=invalid&ag=${ag}`)
    await expect(page.getByText(result(''))).toBeVisible()
    const body = (await aggregation).postDataJSON()
    expect(body.aggregations).toHaveLength(1)
    expect(body).toMatchObject({ query: '', from: searches[1].postDataJSON().from, to: searches[1].postDataJSON().to })
    expect(searches).toHaveLength(2)
    const editor = page.locator('.cm-content')
    await editor.pressSequentially('updated')
    const refresh = page.waitForRequest('**/seqapi/v1/aggregation')
    await editor.press('Enter')
    await expect(page.getByText(result('updated'))).toBeVisible()
    expect((await refresh).postDataJSON().query).toBe('updated')
    const records = new URL(page.url()).searchParams.getAll('ag')
    expect(records.map(value => JSON.parse(value))).toEqual([{ field: 'message', fn: 'count' }])
    expect(searches).toHaveLength(3)
  })

  test('adding a histogram replaces the current entry and keeps the unsent draft', async ({ page }) => {
    const searches = trackSearches(page)
    await page.goto('/seq')
    const editor = page.locator('.cm-content')
    await editor.pressSequentially('active')
    await editor.press('Enter')
    await expect(page.getByText(result('active'))).toBeVisible()
    await editor.press('ControlOrMeta+a')
    await page.keyboard.insertText('draft')
    const histogram = page.waitForRequest('**/seqapi/v1/histogram')
    await page.getByText('Add widget').click()
    await page.getByText('Histogram', { exact: true }).click()
    await expect(page).toHaveURL(/q=active&histogram=true$/)
    const { from, to } = searches[0].postDataJSON()
    expect((await histogram).postDataJSON()).toMatchObject({ query: 'active', from, to })
    await expect(editor).toHaveText('draft')
    await page.goBack()
    await expect(page.getByRole('heading', { name: start })).toBeVisible()
    expect(searches).toHaveLength(1)
  })
  test('a widget can be prepared before the first search without changing the URL', async ({ page }) => {
    const calls: Request[] = []
    page.on('request', request => {
      if (/\/(search|histogram)$/.test(request.url())) calls.push(request)
    })
    await page.goto('/seq')
    await page.getByText('Add widget').click()
    await page.getByText('Histogram', { exact: true }).click()
    await expect(page.getByRole('heading', { name: start })).toBeVisible()
    await expect(page).toHaveURL(/\/seq$/)
    expect(calls).toHaveLength(0)
    await page.getByRole('button', { name: 'Search', exact: true }).click()
    await expect(page.getByText(result(''))).toBeVisible()
    await expect(page).toHaveURL(/\?q=&histogram=true$/)
    expect(calls).toHaveLength(1)
    expect(calls[0].postDataJSON().histogram.interval).toBeTruthy()
  })

  test('back cancels a pending search and restores the absolute range', async ({ page }) => {
    const searches = trackSearches(page)
    await page.goto('/seq?q=fixed&from=2026-01-01T10:00:00Z&to=2026-01-01T10:10:00Z')
    const row = page.getByText(result('fixed'))
    await expect(row).toBeVisible()
    await page.route('**/seqapi/v1/search', () => { /* Wait for Back to cancel this request. */ }, { times: 1 })
    const pending = page.waitForRequest('**/seqapi/v1/search')
    const editor = page.locator('.cm-content')
    await editor.press('ControlOrMeta+a')
    await page.keyboard.insertText('pending')
    await editor.press('Enter')
    const request = await pending
    await expect(row).toHaveCount(0)
    const aborted = page.waitForEvent('requestfailed', failed => failed === request)
    await page.goBack()
    await aborted
    await expect(row).toBeVisible()
    await expect(editor).toHaveText('fixed')
    expect(searches.map(request => request.postDataJSON().query)).toEqual(['fixed', 'pending', 'fixed'])
    for (const search of searches) {
      expect(search.postDataJSON()).toMatchObject({
        from: '2026-01-01T10:00:00.000Z',
        to: '2026-01-01T10:10:00.000Z',
      })
    }
    await expect(page.getByRole('alert')).toHaveCount(0)
  })

  test('a direct empty search tolerates mixed boundaries and can retry a failure', async ({ page }) => {
    await page.route('**/seqapi/v1/search', route => route.abort('failed'), { times: 1 })
    await page.goto('/seq?q=&from=2026-01-01T10:00:00Z&to=0')
    await expect(page.getByRole('alert')).toContainText('Could not load logs')
    const retry = page.waitForRequest('**/seqapi/v1/search')
    await page.getByRole('button', { name: 'Retry' }).click()
    const { query, from, to } = (await retry).postDataJSON()
    expect(query).toBe('')
    expect(Date.parse(to) - Date.parse(from)).toBe(300000)
    await expect(page.getByText(result(''))).toBeVisible()
  })

  test('selecting part of the histogram applies the draft and pushes the selected range', async ({ page }) => {
    const searches = trackSearches(page)
    await page.route('**/seqapi/v1/search', route => {
      const { from, to } = route.request().postDataJSON()
      const buckets = Array.from({ length: 10 }, (_, index) => ({
        key: String(Date.parse(from) + index * (Date.parse(to) - Date.parse(from)) / 10),
        docCount: '2',
      }))
      return route.fulfill({ json: { events: [event], histogram: { buckets } } })
    })
    await page.goto('/seq?q=first&histogram=true')
    const plot = page.locator('.u-over')
    await expect(plot).toBeVisible()
    const editor = page.locator('.cm-content')
    await editor.press('ControlOrMeta+a')
    await page.keyboard.insertText('next')
    const box = await plot.boundingBox()
    if (!box) throw new Error('Missing histogram plot')
    const y = box.y + box.height / 2
    await page.mouse.move(box.x + box.width / 4, y)
    await page.mouse.down()
    await page.mouse.move(box.x + box.width * 3 / 4, y, { steps: 8 })
    await page.mouse.up()
    await expect(page).toHaveURL(url => url.searchParams.get('q') === 'next' && url.searchParams.has('from'))
    await expect(plot).toBeVisible()
    const initial = searches[0].postDataJSON()
    const selected = searches[1].postDataJSON()
    expect(Date.parse(selected.from)).toBeGreaterThan(Date.parse(initial.from))
    expect(Date.parse(selected.to)).toBeLessThan(Date.parse(initial.to))
    await page.goBack()
    await expect(editor).toHaveText('first')
    await expect(plot).toBeVisible()
    expect(searches.map(request => request.postDataJSON().query)).toEqual(['first', 'next', 'first'])
  })

  async function pagedLogs(page: Page) {
    const calls = trackSearches(page)
    await page.route('**/seqapi/v1/limits', route => route.fulfill({ json: { maxSearchLimit: 2 } }))
    await page.route('**/seqapi/v1/search', route => {
      const { offset, limit, query, withTotal } = route.request().postDataJSON()
      const count = offset === undefined ? 1 : Math.max(0, Math.min(limit, 9 - offset))
      const events = Array.from({ length: count }, (_, i) => ({
        ...event, id: 'id-' + (i + (offset ?? 0)),
        data: { message: query + ' row ' + (i + (offset ?? 0)) },
      }))
      return route.fulfill({ json: { events, total: withTotal ? '9' : undefined } })
    })
    return calls
  }

  test('pagination fades the pressed button into a spinner without resizing the navigation bar', async ({ page }) => {
    await pagedLogs(page)
    await page.goto('/seq?q=logs')
    await expect(page.getByText('logs row 0')).toBeVisible()
    const pagination = page.getByRole('navigation', { name: 'Log pagination' })
    const button = (name: string) => pagination.getByRole('button', { name, exact: true })

    for (const name of ['Use pages', 'Next page', 'Page 4', 'Previous page', 'Use scrolling']) {
      const control = button(name)
      await expect(control).toBeVisible()
      const before = await pagination.boundingBox()
      const pending = new Promise<Route>(resolve => {
        void page.route('**/seqapi/v1/search', route => resolve(route), { times: 1 })
      })
      await control.click()
      const request = await pending
      await expect(control).toHaveAttribute('aria-busy', 'true')
      await expect(control.locator('span[aria-hidden=true]')).toHaveCSS('opacity', '1')
      await expect(control.locator('span').first()).toHaveCSS('opacity', '0')
      await expect(control.locator('.lucide-loader-circle')).toHaveCSS('animation-name', 'spin')
      expect(await pagination.boundingBox()).toEqual(before)
      await expect(pagination.getByRole('status')).toHaveClass(/sr-only/)
      await request.fallback()
      await expect(pagination.locator('[aria-busy=true]')).toHaveCount(0)
    }
    await expect(button('Use pages')).toBeVisible()
  })

  test('pages freeze the applied window, preserve drafts and replace only the current history entry', async ({ page }) => {
    const calls = await pagedLogs(page)
    await page.goto('/seq?q=A&from=900&to=60&env=test&histogram=true#keep')
    const editor = page.locator('.cm-content')
    const button = (name: string) => page.getByRole('button', { name, exact: true })
    await expect(page.getByText('A row 0')).toBeVisible()
    const { from, to } = calls[0].postDataJSON()
    await editor.press('ControlOrMeta+a')
    await page.keyboard.insertText('B')
    await button('Use pages').click()
    await expect(button('Page 1')).toHaveAttribute('aria-current', 'page')
    await button('Next page').click()
    await expect(page.getByText('A row 2')).toBeVisible()
    const jump = page.getByRole('textbox', { name: 'Go to page' })
    await jump.fill('3x')
    await jump.press('Enter')
    await expect(jump).toHaveAttribute('aria-invalid', 'true')
    await jump.fill('4')
    await jump.press('Enter')
    await expect(page.getByText('A row 6')).toBeVisible()
    await expect(editor).toHaveText('B')
    const url = new URL(page.url())
    expect(url.hash).toBe('#keep')
    expect(Object.fromEntries(url.searchParams)).toMatchObject({
      q: 'A', from, to, page: '4', order: 'desc', env: 'test', histogram: 'true',
    })
    expect(calls.map(r => r.postDataJSON().offset)).toEqual([undefined, 0, 2, 6])
    for (const [i, request] of calls.slice(1).entries()) {
      expect(request.postDataJSON()).toMatchObject({ query: 'A', from, to, limit: 2, withTotal: i === 0 })
      expect(request.postDataJSON()).not.toHaveProperty('histogram')
      expect(request.postDataJSON()).not.toHaveProperty('offset_id')
    }
    await editor.press('Enter')
    await expect(page.getByText('B row 0')).toBeVisible()
    expect(calls[4].postDataJSON()).toMatchObject({ query: 'B', from, to, offset: 0, withTotal: true })
    await button('Page 3').click()
    await expect(page.getByText('B row 4')).toBeVisible()
    await page.goBack()
    await expect(page.getByText('A row 6')).toBeVisible()
    await expect(editor).toHaveText('A')
    await page.goForward()
    await expect(page.getByText('B row 4')).toBeVisible()
    await button('Use scrolling').click()
    await expect(page.getByText('B row 0')).toBeVisible()
    await expect(page.getByText('until the next search.', { exact: false })).toHaveCount(0)
    const datePicker = page.getByRole('button').filter({ has: page.locator('time[datetime]') })
    await expect(datePicker).toBeVisible()
    await expect(datePicker.locator('time').first()).toHaveAttribute('datetime', from)
    await expect(datePicker.locator('time').last()).toHaveAttribute('datetime', to)
    expect(calls.at(-1)!.postDataJSON()).toMatchObject({ query: 'B', from, to })
    expect(new URL(page.url()).searchParams.has('page')).toBe(false)
    await editor.press('Enter')
    await expect.poll(() => calls.length).toBe(10)
    await expect(button('15 minutes ago - 1 minute ago')).toBeVisible()
    const refreshed = calls[9].postDataJSON()
    expect(refreshed.from).not.toBe(from)
    expect(Date.parse(refreshed.to) - Date.parse(refreshed.from)).toBe(840000)
    expect(Object.fromEntries(new URL(page.url()).searchParams)).toMatchObject({ from: '900', to: '60' })
    await page.goBack()
    await expect(page.getByText('A row 6')).toBeVisible()
    expect(calls).toHaveLength(11)
  })

  test('a direct page loads once, keeps the displayed page on failure and retries the same target', async ({ page }) => {
    const calls = await pagedLogs(page)
    await page.goto('/seq?q=logs&page=2&order=asc')
    await expect(page.getByText('logs row 2')).toBeVisible()
    expect(calls).toHaveLength(1)
    const { from, to } = calls[0].postDataJSON()
    expect(calls[0].postDataJSON()).toMatchObject({ order: 'asc', offset: 2, withTotal: true })
    await expect(page).toHaveURL(url => url.searchParams.get('from') === from)
    await page.route('**/seqapi/v1/search', route => route.abort('failed'), { times: 1 })
    await page.getByRole('button', { name: 'Page 3' }).click()
    await expect(page.getByRole('alert')).toContainText('Could not load page 3. Showing page 2.')
    await expect(page.getByText('logs row 2')).toBeVisible()
    await expect(page).toHaveURL(url => url.searchParams.get('page') === '3')
    await page.getByRole('button', { name: 'Retry' }).click()
    await expect(page.getByText('logs row 4')).toBeVisible()
    expect(calls[2].postDataJSON()).toEqual(calls[1].postDataJSON())
    await page.locator('thead svg.cursor-pointer').first().click()
    await expect(page.getByText('logs row 0')).toBeVisible()
    expect(calls[3].postDataJSON()).toMatchObject({ order: 'desc', from, to, offset: 0, withTotal: false })
    await expect(page).toHaveURL(url => url.searchParams.get('order') === 'desc' && url.searchParams.get('page') === '1')
    await page.getByRole('button', { name: 'Page 3' }).click()
    await expect(page.getByText('logs row 4')).toBeVisible()
    await page.locator('.cm-content').press('Enter')
    await expect.poll(() => calls.length).toBe(6)
    expect(calls[5].postDataJSON()).toMatchObject({ from, to, offset: 0, withTotal: true })
  })

  test('a partial page keeps its rows and offers a recount without guessing the last page', async ({ page }) => {
    const calls = await pagedLogs(page)
    await page.route('**/seqapi/v1/search', route => route.fulfill({
      json: { events: [event], partialResponse: true, total: '9' },
    }), { times: 1 })
    await page.goto('/seq?q=logs&page=2')
    await expect(page.getByText('Fixture log', { exact: true })).toBeVisible()
    await expect(page.getByText('Only partial results are available.')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Next page' })).toHaveCount(0)
    await page.getByRole('button', { name: 'Retry' }).click()
    await expect(page.getByRole('button', { name: 'Page 2' })).toHaveAttribute('aria-current', 'page')
    expect(calls.map(r => r.postDataJSON().withTotal)).toEqual([true, true])
    await page.getByText('logs row 2', { exact: true }).click()
    await expect(page.getByRole('button', { name: 'Open in new tab' })).toBeVisible()
    await page.getByRole('button', { name: 'Next page' }).click()
    await expect(page.getByText('logs row 4', { exact: true })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Open in new tab' })).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Next page' })).toBeFocused()
  })

  test('invalid and out-of-range pages do not trigger intermediate page requests', async ({ page }) => {
    const calls = await pagedLogs(page)
    await page.goto('/seq?page=3')
    await expect(page.getByRole('heading', { name: start })).toBeVisible()
    expect(calls).toHaveLength(0)
    await page.goto('/seq?q=test&page=3x&env=prod#keep')
    await expect(page.getByText('test row 0')).toBeVisible()
    await expect(page).toHaveURL(url => !url.searchParams.has('page') && url.hash === '#keep')
    await page.goto('/seq?q=test&page=10')
    await expect(page.getByText(/outside the results/)).toBeVisible()
    await page.getByRole('button', { name: 'Go to page 5' }).click()
    await expect(page.getByText('test row 8')).toBeVisible()
    expect(calls.map(r => r.postDataJSON().offset)).toEqual([undefined, 18, 8])
  })

  test('short tables keep loading by the last ID until one empty response', async ({ page }) => {
    const searches = trackSearches(page)
    await page.route('**/seqapi/v1/limits', route => route.fulfill({ json: { maxSearchLimit: 2 } }))
    const batches = [['r/a', 'r/b'], ['r/c', 'r/d'], []]
    await page.route('**/seqapi/v1/search', route => {
      const ids = batches.shift() ?? []
      return route.fulfill({ json: { events: ids.map(id => ({ ...event, id, data: { message: id } })) } })
    })
    await page.goto('/seq?q=short')
    await expect.poll(() => searches.length).toBe(3)
    await expect(page.getByText('Loading more logs…')).toHaveCount(0)
    await expect(page.getByText(/^r\/[a-d]$/)).toHaveCount(4)
    expect(searches.map(r => r.postDataJSON().offset_id)).toEqual([undefined, 'r/b', 'r/d'])
    for (const request of searches) {
      expect(request.postDataJSON().limit).toBe(2)
      expect(request.postDataJSON()).not.toHaveProperty('offset')
      expect(request.postDataJSON()).not.toHaveProperty('withTotal')
    }
    await expect(page.getByRole('alert')).toHaveCount(0)
  })

  test('a partial tail pauses scrolling and retry replaces only the preview', async ({ page }) => {
    const searches = trackSearches(page)
    await page.route('**/seqapi/v1/limits', route => route.fulfill({ json: { maxSearchLimit: 2 } }))
    const row = (id: string) => ({ ...event, id, data: { message: id } })
    const batches = [
      { events: [row('saved'), row('boundary')] },
      { events: [row('preview'), row('partial')], partialResponse: true },
      { events: [row('replacement')] },
    ]
    await page.route('**/seqapi/v1/search', route => route.fulfill({ json: batches.shift() ?? {} }))
    await page.goto('/seq?q=partial')
    await expect(page.getByText('Only partial results are available.')).toBeVisible()
    await page.getByText('preview', { exact: true }).click()
    await expect(page.getByRole('button', { name: 'Open in new tab' })).toBeVisible()
    expect(searches).toHaveLength(2)
    await page.getByRole('button', { name: 'Retry' }).click()
    await expect(page.getByText('replacement', { exact: true })).toBeVisible()
    await expect(page.getByText('preview', { exact: true })).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Open in new tab' })).toHaveCount(0)
    await expect(page.getByText('saved', { exact: true })).toHaveCount(1)
    await expect(page.getByText('Only partial results are available.')).toHaveCount(0)
    expect(searches.map(r => r.postDataJSON().offset_id)).toEqual([undefined, 'boundary', 'boundary'])
  })

  test('a server ignoring the cursor cannot start a loop or duplicate rows', async ({ page }) => {
    const searches = trackSearches(page)
    await page.route('**/seqapi/v1/limits', route => route.fulfill({ json: { maxSearchLimit: 1 } }))
    await page.route('**/seqapi/v1/search', route => route.fulfill({ json: { events: [event] } }))
    await page.goto('/seq?q=duplicate')
    await expect(page.getByText(/repeated logs/)).toBeVisible()
    await expect(page.getByText('Fixture log', { exact: true })).toHaveCount(1)
    expect(searches).toHaveLength(2)
    await page.route('**/seqapi/v1/search', route => route.fulfill({ json: { events: [] } }), { times: 1 })
    await page.getByRole('button', { name: 'Retry' }).click()
    await expect(page.getByText(/repeated logs/)).toHaveCount(0)
    await expect(page.getByText('Fixture log', { exact: true })).toHaveCount(1)
    expect(searches.map(r => r.postDataJSON().offset_id)).toEqual([undefined, event.id, event.id])
  })

  test('sorting and retrying a failed next batch keep the applied query and time window', async ({ page }) => {
    const searches = trackSearches(page)
    let fail = true
    await page.route('**/seqapi/v1/limits', route => route.fulfill({ json: { maxSearchLimit: 37 } }))
    await page.route('**/seqapi/v1/search', route => {
      const { offset_id, limit } = route.request().postDataJSON()
      const offset = offset_id ? limit : 0
      if (offset_id && fail) {
        fail = false
        return route.abort('failed')
      }
      const events = Array.from({ length: offset ? 1 : limit }, (_, index) => ({
        ...event,
        id: 'opaque/' + (offset + index),
        data: { message: `Row ${offset + index}` },
      }))
      return route.fulfill({ json: { events, total: String(limit + 1) } })
    })
    await page.goto('/seq?q=applied')
    const editor = page.locator('.cm-content')
    const first = page.getByText('Row 0', { exact: true })
    await expect(first).toBeVisible()
    await editor.press('ControlOrMeta+a')
    await page.keyboard.insertText('draft')
    await page.locator('thead svg.cursor-pointer').first().click()
    await expect.poll(() => searches.length).toBe(2)
    await page.locator('tbody tr').last().scrollIntoViewIfNeeded()
    await expect(page.getByRole('alert')).toContainText('Could not load logs')
    await expect(first).toBeAttached()
    await page.getByRole('button', { name: 'Retry' }).click()
    const { from, to, limit } = searches[0].postDataJSON()
    await expect(page.getByText(`Row ${limit}`, { exact: true })).toBeVisible()
    await expect(editor).toHaveText('draft')
    expect(searches.map(request => request.postDataJSON().limit)).toEqual([37, 37, 37, 37])
    const cursor = 'opaque/' + (limit - 1)
    expect(searches.map(request => request.postDataJSON().offset_id)).toEqual([undefined, undefined, cursor, cursor])
    expect(searches[3].postDataJSON()).toEqual(searches[2].postDataJSON())
    for (const search of searches) {
      expect(search.postDataJSON()).not.toHaveProperty('offset')
      expect(search.postDataJSON()).not.toHaveProperty('withTotal')
    }
    for (const search of searches.slice(1)) {
      expect(search.postDataJSON()).toMatchObject({ query: 'applied', from, to, order: 'asc' })
    }
  })

  test('partial responses retain rows, a new run clears warnings, and coded errors allow retry', async ({ page }) => {
    const searches = trackSearches(page)
    await page.route('**/seqapi/v1/search', route => route.fulfill({ json: {
      events: [event], error: { code: 'ERROR_CODE_PARTIAL_RESPONSE', message: 'Some shards timed out' },
    } }), { times: 1 })
    await page.goto('/seq?q=first')
    await expect(page.getByRole('status')).toContainText('Some shards timed out')
    await expect(page.getByText('Fixture log', { exact: true })).toBeVisible()

    await page.route('**/seqapi/v1/search', route => route.fulfill({ json: {
      error: { code: 'ERROR_CODE_QUERY_TOO_HEAVY' },
    } }), { times: 1 })
    const editor = page.locator('.cm-content')
    await editor.press('ControlOrMeta+a')
    await page.keyboard.insertText('second')
    await editor.press('Enter')
    await expect(page.getByRole('alert')).toContainText('shorter time range')
    const alert = page.getByRole('alert')
    const message = await alert.getByText(/shorter time range/).boundingBox()
    const retry = await alert.getByRole('button', { name: 'Retry' }).boundingBox()
    for (const box of [message!, retry!]) {
      expect(Math.abs(box.x + box.width / 2 - page.viewportSize()!.width / 2)).toBeLessThan(2)
    }
    await expect(page.getByText('Some shards timed out')).toHaveCount(0)
    await expect(page.getByText('Fixture log', { exact: true })).toHaveCount(0)
    await expect(page.getByText('No results.')).toHaveCount(0)

    await editor.pressSequentially('draft')
    await page.getByRole('button', { name: 'Retry' }).click()
    await expect(page.getByText(result('second'))).toBeVisible()
    expect(searches[2].postDataJSON()).toEqual(searches[1].postDataJSON())
    await expect(editor).toHaveText('seconddraft')
    await page.route('**/seqapi/v1/search', route => route.fulfill({ json: {
      events: [], total: '0', error: { code: 'ERROR_CODE_NO', message: 'OK' },
    } }))
    await editor.press('Enter')
    await expect(page.getByText('No results.')).toBeVisible()
    await expect(page.getByRole('alert')).toHaveCount(0)
  })

  test('a new run cancels outstanding rows and widgets without stale notifications', async ({ page }) => {
    const failed: Request[] = []
    const errors: string[] = []
    page.on('requestfailed', request => failed.push(request))
    page.on('pageerror', error => errors.push(error.message))
    const pending = ['search', 'aggregation', 'histogram']
    for (const endpoint of pending) {
      await page.route('**/seqapi/v1/' + endpoint, () => { /* Superseded below. */ }, { times: 1 })
    }
    const requests = pending.map(endpoint => page.waitForRequest('**/seqapi/v1/' + endpoint))
    const ag = encodeURIComponent(JSON.stringify({ field: 'message', fn: 'count' }))
    await page.goto(`/seq?q=old&ag=${ag}`)
    await page.getByText('Add widget').click()
    await page.getByText('Histogram', { exact: true }).click()
    const old = await Promise.all(requests)
    // Reka restores focus asynchronously after selecting the menu item.
    await expect(page.getByRole('button', { name: 'Add widget' }).first()).toBeFocused()
    await page.route('**/seqapi/v1/aggregation', route => route.fulfill({ json: { aggregations: [{ buckets: [] }] } }))
    const editor = page.locator('.cm-content')
    await editor.press('ControlOrMeta+a')
    await page.keyboard.insertText('new')
    await expect(editor).toHaveText('new')
    await editor.press('Enter')
    await expect(page.getByText(result('new'))).toBeVisible()
    await expect.poll(() => old.every(request => failed.includes(request))).toBe(true)
    await expect(page.getByRole('alert')).toHaveCount(0)
    await expect(page.locator('[data-sonner-toast]')).toHaveCount(0)
    expect(errors).toEqual([])
  })

  test('histogram placeholders match the time axis and keep the table in place', async ({ page }) => {
    const held: Route[] = []
    await page.route('**/seqapi/v1/search', route => { held.push(route) })
    await page.goto('/seq?q=first&histogram=true&from=2026-01-01T10:00:00Z&to=2026-01-01T10:04:00Z')
    const loading = page.getByRole('status').filter({ hasText: 'Loading histogram…' })
    // Four minutes with a ten-second step, including both endpoints.
    await expect(loading.locator('[data-slot="skeleton"]')).toHaveCount(25)
    const tableTop = () => page.locator('thead').evaluate(el => el.getBoundingClientRect().top)
    const top = await tableTop()
    await expect.poll(() => held.length).toBe(1)
    const buckets = [{ key: String(Date.parse(event.time)), docCount: '12' }]
    await held[0].fulfill({ json: { events: [event], histogram: { buckets } } })
    await expect(page.locator('.u-over')).toBeVisible()
    await expect(loading).toHaveCount(0)
    expect(await tableTop()).toBe(top)
  })

  test('a pending separate histogram survives sorting and is not requested with the rows', async ({ page }) => {
    const searches = trackSearches(page)
    const held: Route[] = []
    await page.route('**/seqapi/v1/histogram', route => { held.push(route) })
    await page.goto('/seq?q=first')
    await expect(page.getByText(result('first'))).toBeVisible()
    await page.getByText('Add widget').click()
    await page.getByText('Histogram', { exact: true }).click()
    const loading = page.getByRole('status').filter({ hasText: 'Loading histogram…' })
    await expect(loading.locator('[data-slot="skeleton"]').first()).toBeVisible()
    const height = await loading.evaluate(el => el.clientHeight)
    await page.locator('thead svg.cursor-pointer').first().click()
    await expect.poll(() => searches.length).toBe(2)
    await expect(page.getByText(result('first'))).toBeVisible()
    const { from, to } = searches[0].postDataJSON()
    expect(searches[1].postDataJSON()).toMatchObject({ from, to, order: 'asc' })
    expect(searches[1].postDataJSON().histogram).toBeUndefined()
    await expect(loading).toBeVisible()
    expect(held).toHaveLength(1)
    await held[0].fulfill({ json: { histogram: { buckets: [] } } })
    await expect(page.getByText('No histogram data.')).toBeVisible()
    expect(await page.getByText('No histogram data.').evaluate(el => el.clientHeight)).toBe(height)
  })

  test('a new run cancels a pending cursor request and clears expanded rows', async ({ page }) => {
    const searches = trackSearches(page)
    await page.route('**/seqapi/v1/search', route => {
      const { offset_id, limit, query } = route.request().postDataJSON()
      if (query !== 'first') return route.fallback()
      if (offset_id) return
      const events = Array.from({ length: limit }, (_, index) => ({
        ...event,
        id: String(index),
        data: { message: `Old row ${index}` },
      }))
      return route.fulfill({ json: { events } })
    })
    await page.goto('/seq?q=first')
    await page.getByText('Old row 0', { exact: true }).click()
    await expect(page.getByRole('button', { name: 'Open in new tab' })).toBeVisible()
    const editor = page.locator('.cm-content')
    await editor.press('ControlOrMeta+a')
    await page.keyboard.insertText('second')
    const more = page.waitForRequest('**/seqapi/v1/search')
    await page.locator('tbody tr').last().scrollIntoViewIfNeeded()
    const request = await more
    await expect(page.getByText('Loading more logs…')).toBeVisible()
    await expect(page.getByRole('cell', { name: 'Old row 0', exact: true })).toBeAttached()
    const { from, to, limit } = searches[0].postDataJSON()
    expect(request.postDataJSON()).toMatchObject({ query: 'first', offset_id: String(limit - 1), from, to })

    const cancelled = page.waitForEvent('requestfailed', failed => failed === request)
    await page.getByRole('button', { name: 'Search', exact: true }).click()
    await cancelled
    await expect(page.getByText(result('second'))).toBeVisible()
    await expect(page.getByText('Only partial results are available.')).toHaveCount(0)
    await expect(page.getByText('Loading more logs…')).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Open in new tab' })).toHaveCount(0)
    await expect(page.getByRole('alert')).toHaveCount(0)
    expect(searches.map(request => request.postDataJSON().offset_id)).toEqual([undefined, String(limit - 1), undefined])
    for (const search of searches) expect(search.postDataJSON()).not.toHaveProperty('offset')
  })

  const ag = (field: string, extra = {}) => encodeURIComponent(JSON.stringify({ field, fn: 'count', ...extra }))
  const buckets = (key: string) => ({ buckets: [{ key, value: 7 }] })
  const configs = (page: Page) => new URL(page.url()).searchParams.getAll('ag').map(record => JSON.parse(record))
  const widget = (page: Page, field: string) => page.locator('[data-widget-id]').filter({
    has: page.getByText(`count (${field})`, { exact: true }),
  })

  async function action(page: Page, field: string, name: string) {
    await widget(page, field).getByRole('button', { name: 'Widget actions' }).click()
    await page.getByRole('menuitem', { name, exact: true }).click()
    if (name === 'Delete') {
      const confirmation = page.getByRole('alertdialog', { name: 'Delete aggregation?' })
      await expect(confirmation).toContainText('count (' + field + ')')
      await confirmation.getByRole('button', { name: 'Delete aggregation' }).click()
    }
  }

  test('aggregation batches respect a one-widget server limit shared with search', async ({ page }) => {
    let limits = 0
    const batches: string[][] = []
    await page.route('**/seqapi/v1/limits', route => {
      limits++
      return route.fulfill({ json: { maxSearchLimit: 100, maxAggregationsPerRequest: 1 } })
    })
    await page.route('**/seqapi/v1/aggregation', route => {
      const fields = route.request().postDataJSON().aggregations.map(({ field }: { field: string }) => field)
      batches.push(fields)
      if (fields.length !== 1) return route.fulfill({ status: 400 })
      return route.fulfill({ json: { aggregations: [buckets(fields[0] + '-result')] } })
    })
    await page.goto(`/seq?q=logs&ag=${ag('service')}&ag=${ag('level')}`)
    await expect(widget(page, 'service')).toContainText('service-result')
    await expect(widget(page, 'level')).toContainText('level-result')
    expect(batches).toEqual([['service'], ['level']])
    expect(limits).toBe(1)
  })

  test('aggregation rows filter by the bucket field without applying the draft', async ({ page }) => {
    const searches = trackSearches(page)
    const calls: Request[] = []
    await page.route('**/seqapi/v1/aggregation', route => {
      calls.push(route.request())
      return route.fulfill({ json: { aggregations: [buckets('api'), buckets('critical')] } })
    })
    const grouped = ag('duration', { fn: 'avg', groupBy: 'level' })
    await page.goto(`/seq?q=logs&ag=${ag('service')}&ag=${grouped}#keep`)
    await expect(page.getByText('critical', { exact: true })).toBeVisible()
    const url = page.url()
    const editor = page.locator('.cm-content')
    await page.getByRole('button', { name: 'Add service to query' }).click()
    await expect(editor).toHaveText('logs AND service:"api"')
    await page.getByRole('button', { name: 'Exclude level from query' }).press('Enter')
    await expect(editor).toHaveText('logs AND service:"api" AND NOT level:"critical"')
    await expect(page).toHaveURL(url)
    await expect(page.getByText(result('logs'))).toBeVisible()
    expect(searches).toHaveLength(1)
    expect(calls).toHaveLength(1)
  })

  test('resize saves the widget size in the link and reset keeps its data', async ({ page }) => {
    const searches = trackSearches(page)
    const calls: Request[] = []
    await page.route('**/seqapi/v1/aggregation', route => {
      calls.push(route.request())
      return route.fulfill({ json: { aggregations: [buckets('api')] } })
    })
    await page.goto(`/seq?q=live&ag=${ag('service')}#keep`)
    const card = widget(page, 'service')
    const grip = card.getByRole('button', { name: 'Resize widget' })
    await expect(card).toContainText('api')
    const initial = configs(page)
    await grip.press('ArrowDown')
    await expect.poll(() => configs(page)[0].height).toBe(380)
    await grip.press('ArrowRight')
    await expect.poll(() => configs(page)[0].width).toBe(5)
    expect(new URL(page.url()).hash).toBe('#keep')
    expect(searches).toHaveLength(1)
    expect(calls).toHaveLength(1)

    await page.reload()
    await expect(card).toContainText('api')
    await expect(card).toHaveCSS('height', '380px')
    await grip.click()
    await page.getByRole('button', { name: 'Reset size' }).click()
    await expect.poll(() => configs(page)).toEqual(initial)
    await expect(card).toHaveCSS('height', '330px')
    await expect(card).toContainText('api')
    expect(searches).toHaveLength(2)
    expect(calls).toHaveLength(2)
  })

  test('fullscreen moves the live table and restores focus without loading data again', async ({ page }) => {
    const searches = trackSearches(page)
    const calls: Request[] = []
    await page.route('**/seqapi/v1/aggregation', route => {
      calls.push(route.request())
      return route.fulfill({ json: { aggregations: [buckets('api')] } })
    })
    await page.goto(`/seq?q=live&ag=${ag('service')}`)
    const card = widget(page, 'service')
    await expect(card).toContainText('api')
    const url = page.url()
    const enter = card.getByRole('button', { name: 'Enter fullscreen' })
    await enter.click()
    const dialog = page.getByRole('dialog')
    await expect(dialog).toContainText('api')
    await dialog.getByRole('button', { name: 'Add service to query' }).click()
    await page.keyboard.press('Escape')
    await expect(enter).toBeFocused()
    await expect(card).toContainText('api')
    await expect(page.locator('.cm-content')).toHaveText('live AND service:"api"')
    await expect(page).toHaveURL(url)
    expect(searches).toHaveLength(1)
    expect(calls).toHaveLength(1)
  })

  test('fullscreen histogram returns the existing plot to the page on close', async ({ page }) => {
    const searches = trackSearches(page)
    await page.route('**/seqapi/v1/search', route => {
      const { from } = route.request().postDataJSON()
      const buckets = [{ key: String(Date.parse(from)), docCount: '2' }]
      return route.fulfill({ json: { events: [event], histogram: { buckets } } })
    })
    await page.goto('/seq?q=first&histogram=true')
    const enter = page.getByRole('button', { name: 'Enter fullscreen' })
    const plot = page.locator('.u-over')
    await expect(plot).toBeVisible()
    await enter.click()
    const dialog = page.getByRole('dialog')
    await expect(dialog.locator('.u-over')).toBeVisible()
    await expect(plot).toHaveCount(1)
    await dialog.getByRole('button', { name: 'Exit fullscreen' }).click()
    await expect(enter).toBeFocused()
    await expect(plot).toBeVisible()
    expect(searches).toHaveLength(1)
  })

  test('top values from a pinned field use the displayed window and keep the draft', async ({ page }) => {
    const searches = trackSearches(page)
    const fields = [{ name: 'trace_id', type: 'keyword' }]
    await page.route('**/seqapi/v1/fields', route => route.fulfill({ json: { fields } }))
    await page.route('**/seqapi/v1/fields/pinned', route => route.fulfill({ json: { fields } }))
    await page.route('**/seqapi/v1/search', route => route.fulfill({ json: { events: [event] } }))
    await page.route('**/seqapi/v1/aggregation', route => route.fulfill({
      json: { aggregations: [buckets('top-trace')] },
    }))
    await page.goto('/seq?q=applied&from=900&to=60#keep')
    await page.getByText('Fixture log', { exact: true }).click()
    const editor = page.locator('.cm-content')
    await editor.press('ControlOrMeta+a')
    await page.keyboard.insertText('draft')
    const actions = page.getByRole('button', { name: 'Actions for trace_id' })
    await expect(actions).toHaveCount(2)
    await actions.first().press('Enter')
    const pending = page.waitForRequest('**/seqapi/v1/aggregation')
    await page.getByRole('menuitem', { name: 'Show top values' }).press('Enter')
    const { from, to } = searches[0].postDataJSON()
    expect((await pending).postDataJSON()).toMatchObject({
      query: 'applied', from, to, aggregations: [{ field: 'trace_id', agg_func: 'count' }],
    })
    await expect(widget(page, 'trace_id')).toContainText('top-trace')
    await expect.poll(() => configs(page)).toEqual([{ field: 'trace_id', fn: 'count' }])
    await expect(editor).toHaveText('draft')
    expect(new URL(page.url()).hash).toBe('#keep')
    expect(searches).toHaveLength(1)
    await page.reload()
    await expect(widget(page, 'trace_id')).toContainText('top-trace')
  })

  test('reordering and deleting during a shared batch preserves surviving slots and response positions', async ({ page }) => {
    const searches = trackSearches(page)
    const held: Route[] = []
    await page.route('**/seqapi/v1/aggregation', route => { held.push(route) })
    await page.goto(`/seq?q=live&ag=${ag('one')}&ag=${ag('two')}&ag=${ag('three')}`)
    await expect.poll(() => held.length).toBe(1)
    const id = await widget(page, 'two').getAttribute('data-widget-id')
    await action(page, 'two', 'Move up')
    await expect.poll(() => configs(page).map(item => item.field)).toEqual(['two', 'one', 'three'])
    await action(page, 'one', 'Delete')
    await expect.poll(() => configs(page).map(item => item.field)).toEqual(['two', 'three'])
    await held[0].fulfill({ json: { aggregations: [buckets('removed'), buckets('second'), buckets('third')] } })
    await expect(widget(page, 'two')).toContainText('second')
    await expect(widget(page, 'three')).toContainText('third')
    await expect(widget(page, 'two')).toHaveAttribute('data-widget-id', id!)
    await expect(page.getByText('removed', { exact: true })).toHaveCount(0)
    expect(configs(page)).toEqual([{ field: 'two', fn: 'count' }, { field: 'three', fn: 'count' }])
    expect(held).toHaveLength(1)
    expect(searches).toHaveLength(1)
  })

  test('refresh, retry and cancellation are local to one aggregation', async ({ page }) => {
    const searches = trackSearches(page)
    const held: Route[] = []
    await page.route('**/seqapi/v1/aggregation', route => { held.push(route) })
    await page.goto(`/seq?q=live&ag=${ag('one')}&ag=${ag('two')}`)
    await expect.poll(() => held.length).toBe(1)
    await held[0].fulfill({ json: { aggregations: [buckets('first'), buckets('second')] } })
    await expect(widget(page, 'two')).toContainText('second')
    const editor = page.locator('.cm-content')
    await editor.press('ControlOrMeta+a')
    await page.keyboard.insertText('draft')
    await action(page, 'one', 'Refresh')
    await expect.poll(() => held.length).toBe(2)
    await held[1].fulfill({ status: 500, json: { message: 'Temporary failure' } })
    await expect(widget(page, 'one').getByRole('alert')).toContainText('Temporary failure')
    await widget(page, 'one').getByRole('button', { name: 'Retry' }).click()
    await expect.poll(() => held.length).toBe(3)
    const { from, to } = searches[0].postDataJSON()
    for (const route of held.slice(1)) {
      expect(route.request().postDataJSON()).toMatchObject({
        query: 'live', from, to, aggregations: [{ field: 'one' }],
      })
    }
    const cancelled = page.waitForEvent('requestfailed', request => request === held[2].request())
    await action(page, 'one', 'Delete')
    await cancelled
    await expect(widget(page, 'two')).toContainText('second')
    await expect(page.getByRole('alert')).toHaveCount(0)
    await expect(editor).toHaveText('draft')
    expect(searches).toHaveLength(1)
    expect(held).toHaveLength(3)
  })

  test('preview stays separate and a chart-only edit reuses existing data', async ({ page }) => {
    const requests: Request[] = []
    await page.route('**/seqapi/v1/aggregation', route => {
      requests.push(route.request())
      return route.fulfill({ json: { aggregations: [buckets(requests.length === 1 ? 'original' : 'preview-bucket')] } })
    })
    await page.goto(`/seq?q=live&ag=${ag('one')}`)
    await expect(widget(page, 'one')).toContainText('original')
    const original = page.url()
    const id = await widget(page, 'one').getAttribute('data-widget-id')
    await action(page, 'one', 'Edit')
    const dialog = page.getByRole('dialog')
    const held: Route[] = []
    await page.route('**/seqapi/v1/aggregation', route => { held.push(route) }, { times: 1 })
    await dialog.getByRole('button', { name: 'Preview' }).click()
    await expect(dialog.getByRole('status')).toContainText('Loading aggregation')
    await expect.poll(() => held.length).toBe(1)
    const pending = await dialog.locator('[data-widget-id]').boundingBox()
    await held[0].fallback()
    await expect(dialog).toContainText('preview-bucket')
    const form = await dialog.getByRole('region', { name: 'First calculation' }).boundingBox()
    const preview = await dialog.locator('[data-widget-id]').boundingBox()
    expect(preview!.x).toBeCloseTo(form!.x)
    expect(preview!.width).toBeCloseTo(form!.width)
    expect(preview!.y).toBeGreaterThan(form!.y + form!.height)
    expect(preview!.height).toBeLessThan(250)
    expect(preview!.height).toBeCloseTo(pending!.height)
    await expect(page).toHaveURL(original)
    await dialog.getByRole('button', { name: 'Cancel' }).click()
    await expect(dialog).toHaveCount(0)
    await expect(widget(page, 'one')).toContainText('original')
    await action(page, 'one', 'Edit')
    await dialog.getByRole('tab', { name: 'Pie chart' }).click()
    await dialog.getByRole('button', { name: 'Save' }).click()
    await expect.poll(() => configs(page)[0].showType).toBe('chart')
    await expect(widget(page, 'one').locator('canvas')).toBeVisible()
    await expect(widget(page, 'one')).toHaveAttribute('data-widget-id', id!)
    expect(requests).toHaveLength(2)
  })

  test('a multi-row preview reserves the edited table height while loading and refreshing', async ({ page }) => {
    const rows = Array.from({ length: 8 }, (_, index) => ({ key: 'bucket-' + index, value: 7 }))
    const json = { aggregations: [{ buckets: rows }] }
    await page.route('**/seqapi/v1/aggregation', route => route.fulfill({ json }))
    await page.goto(`/seq?q=live&ag=${ag('one')}`)
    await expect(widget(page, 'one')).toContainText('bucket-0')
    await action(page, 'one', 'Edit')
    const dialog = page.getByRole('dialog')
    const preview = dialog.locator('[data-widget-id]')
    const held: Route[] = []
    await page.route('**/seqapi/v1/aggregation', route => { held.push(route) })
    for (let i = 0; i < 2; i++) {
      await dialog.getByRole('button', { name: 'Preview' }).click()
      await expect.poll(() => held.length).toBe(i + 1)
      await expect(preview.getByRole('status')).toContainText('Loading aggregation')
      const pending = await preview.boundingBox()
      await held[i].fulfill({ json })
      await expect(preview).toContainText('bucket-0')
      expect((await preview.boundingBox())!.height).toBeCloseTo(pending!.height)
    }
  })

  test('two identical configurations are distinct and only the edited widget reloads', async ({ page }) => {
    const requests: Request[] = []
    await page.route('**/seqapi/v1/fields', route => route.fulfill({ json: {
      fields: [{ name: 'one', type: 'keyword' }, { name: 'two', type: 'keyword' }],
    } }))
    await page.route('**/seqapi/v1/aggregation', route => {
      requests.push(route.request())
      const aggregations = requests.length === 1 ? [buckets('original'), buckets('copy')] : [buckets('changed')]
      return route.fulfill({ json: { aggregations } })
    })
    await page.goto(`/seq?q=live&ag=${ag('one')}&ag=${ag('one')}`)
    await expect(widget(page, 'one')).toHaveCount(2)
    const first = await widget(page, 'one').first().getAttribute('data-widget-id')
    const last = await widget(page, 'one').last().getAttribute('data-widget-id')
    expect(first).not.toBe(last)
    await widget(page, 'one').last().getByRole('button', { name: 'Widget actions' }).click()
    await page.getByRole('menuitem', { name: 'Edit' }).click()
    const dialog = page.getByRole('dialog')
    await dialog.getByPlaceholder('service').fill('two')
    await page.getByRole('option', { name: 'two' }).click()
    await dialog.getByRole('button', { name: 'Save' }).click()
    await expect(widget(page, 'two')).toContainText('changed')
    await expect(widget(page, 'two')).toHaveAttribute('data-widget-id', last!)
    await expect(widget(page, 'one')).toContainText('original')
    expect(requests[1].postDataJSON().aggregations).toMatchObject([{ field: 'two' }])
    expect(requests).toHaveLength(2)
  })

  test('a late shared response only updates widgets that still need it', async ({ page }) => {
    const held: Route[] = []
    await page.route('**/seqapi/v1/aggregation', route => { held.push(route) })
    await page.goto(`/seq?q=live&ag=${ag('one')}&ag=${ag('two')}`)
    await expect.poll(() => held.length).toBe(1)
    await action(page, 'one', 'Refresh')
    await expect.poll(() => held.length).toBe(2)
    await held[1].fulfill({ json: { aggregations: [buckets('new')] } })
    await expect(widget(page, 'one')).toContainText('new')
    await held[0].fulfill({ json: { aggregations: [buckets('stale'), buckets('second')] } })
    await expect(widget(page, 'two')).toContainText('second')
    await expect(widget(page, 'one')).toContainText('new')
    await expect(page.getByText('stale', { exact: true })).toHaveCount(0)
  })

  test('queued groups use the run clock and skip a deleted widget', async ({ page }) => {
    const searches = trackSearches(page)
    const held: Route[] = []
    await page.route('**/seqapi/v1/aggregation', route => { held.push(route) })
    const independent = ag('custom', { query: 'own', from: { minutes: 15 }, showType: 'pie-chart' })
    await page.goto(`/seq?q=live&ag=${ag('one')}&ag=${ag('skip', { query: 'deleted' })}&ag=${independent}`)
    await expect.poll(() => held.length).toBe(1)
    await action(page, 'skip', 'Delete')
    const response = { json: { aggregations: [buckets('response')] } }
    await held[0].fulfill(response)
    await expect.poll(() => held.length).toBe(2)
    await held[1].fulfill(response)
    await expect(widget(page, 'custom').locator('canvas')).toBeVisible()
    const requests = held.map(route => route.request())
    const { to } = searches[0].postDataJSON()
    expect(requests.map(request => request.postDataJSON().query)).toEqual(['live', 'own'])
    expect(requests[1].postDataJSON()).toMatchObject({
      from: new Date(Date.parse(to) - 900000).toISOString(), to,
    })
    expect(configs(page)[1].showType).toBe('chart')
  })

  test('closing a preview cancels its request without adding a widget or rerunning the search', async ({ page }) => {
    const searches = trackSearches(page)
    await page.route('**/seqapi/v1/fields', route => route.fulfill({ json: {
      fields: [{ name: 'one', type: 'keyword' }],
    } }))
    await page.route('**/seqapi/v1/aggregation', () => { /* Wait for cancellation. */ }, { times: 1 })
    await page.goto('/seq?q=live')
    await page.getByText('Add widget').click()
    await page.getByRole('menuitem', { name: 'Aggregation' }).click()
    const dialog = page.getByRole('dialog')
    await dialog.getByPlaceholder('service').fill('one')
    await page.getByRole('option', { name: 'one' }).click()
    const pending = page.waitForRequest('**/seqapi/v1/aggregation')
    await dialog.getByRole('button', { name: 'Preview' }).click()
    const request = await pending
    const cancelled = page.waitForEvent('requestfailed', failed => failed === request)
    await dialog.getByRole('button', { name: 'Cancel' }).click()
    await cancelled
    await expect(dialog).toHaveCount(0)
    await expect(page.locator('[data-widget-id]')).toHaveCount(0)
    expect(configs(page)).toEqual([])
    expect(searches).toHaveLength(1)
  })

  test('a histogram API error can be retried independently of rows and aggregations', async ({ page }) => {
    const searches = trackSearches(page)
    const requests: Request[] = []
    await page.route('**/seqapi/v1/aggregation', route => {
      requests.push(route.request())
      return route.fulfill({ json: { aggregations: [buckets('kept')] } })
    })
    await page.route('**/seqapi/v1/histogram', route => route.fulfill({
      json: { error: { code: 'ERROR_CODE_QUERY_TOO_HEAVY' } },
    }), { times: 1 })
    await page.goto(`/seq?q=live&ag=${ag('one')}`)
    await expect(widget(page, 'one')).toContainText('kept')
    await page.getByText('Add widget').click()
    await page.getByText('Histogram', { exact: true }).click()
    await expect(page.getByRole('alert')).toContainText('Could not load histogram.')
    const retry = page.waitForRequest('**/seqapi/v1/histogram')
    await page.getByRole('button', { name: 'Retry' }).click()
    const { from, to } = searches[0].postDataJSON()
    expect((await retry).postDataJSON()).toMatchObject({ query: 'live', from, to })
    await expect(page.getByText('No histogram data.')).toBeVisible()
    await expect(page.getByRole('alert')).toHaveCount(0)
    await expect(widget(page, 'one')).toContainText('kept')
    expect(requests).toHaveLength(1)
    expect(searches).toHaveLength(1)
  })
})

test('field menus preserve page scroll and keep long names separate from values', async ({ page }) => {
  const name = 'kubernetes.labels.' + 'very_long_field_name_'.repeat(5)
  const events = Array.from({ length: 32 }, (_, index) => ({
    ...event, id: 'row-' + index, data: { message: 'Log ' + index, [name]: 'example', level: 6 },
  }))
  await page.route('**/seqapi/v1/search', route => route.fulfill({ json: { events } }))
  await page.goto('/seq?q=fields')
  await page.getByText('Log 0', { exact: true }).click()
  const trigger = page.getByRole('button', { name: 'Actions for ' + name })
  const value = page.getByText('example', { exact: true })
  const chevron = trigger.locator('svg')
  await expect(trigger).toBeVisible()
  const width = await page.evaluate(() => document.documentElement.clientWidth)
  for (const button of [trigger, page.getByRole('button', { name: 'Show surrounding messages' })]) {
    await button.press('Enter')
    await expect(page.getByRole('menu')).toBeVisible()
    expect(await page.evaluate(() => getComputedStyle(document.body).overflowY)).not.toBe('hidden')
    expect(await page.evaluate(() => document.documentElement.clientWidth)).toBe(width)
    await page.keyboard.press('Escape')
    await expect(page.getByRole('menu')).toHaveCount(0)
    await expect(button).toBeFocused()
  }
  for (const width of [1280, 390]) {
    await page.setViewportSize({ width, height: 800 })
    const arrow = (await chevron.boundingBox())!
    const other = (await page.getByRole('button', { name: 'Actions for level' }).locator('svg').boundingBox())!
    expect(Math.abs(arrow.x - other.x)).toBeLessThan(1)
    expect(arrow.x + arrow.width).toBeLessThanOrEqual(width)
    const key = (await trigger.boundingBox())!
    const text = (await value.boundingBox())!
    expect(key.x + key.width <= text.x || key.y + key.height <= text.y).toBe(true)
    expect(await trigger.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true)
  }
})

test('floating pagination and compare controls leave the last row reachable', async ({ page }) => {
  const events = Array.from({ length: 36 }, (_, index) => ({
    ...event, id: 'log-' + index, data: { message: 'Line ' + index },
  }))
  await page.route('**/seqapi/v1/search', route => route.fulfill({ json: { events, total: '36' } }))
  await page.goto('/seq?q=footer')
  const footer = page.getByRole('group', { name: 'Log controls' })
  const compare = footer.getByRole('button', { name: 'Compare logs' })
  const first = page.getByRole('button', { name: 'Compare log-0', exact: true })
  await expect(first).toBeAttached()
  const before = await first.boundingBox()
  await first.click()
  await expect(compare).toBeDisabled()
  await expect(footer.getByRole('status')).toHaveText('1 of 2 logs selected')
  expect(await first.boundingBox()).toEqual(before)
  await footer.getByRole('button', { name: 'Clear comparison' }).click()
  await expect(first).toHaveAttribute('aria-pressed', 'false')
  await first.press('Enter')
  await expect(footer.getByRole('button', { name: 'Use pages' })).toBeVisible()
  for (const width of [1280, 390]) {
    await page.setViewportSize({ width, height: 700 })
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
    await expect(footer).toBeInViewport({ ratio: 1 })
    const bar = (await footer.boundingBox())!
    const last = (await page.getByRole('button', { name: 'Compare log-35' }).boundingBox())!
    expect(last.y + last.height).toBeLessThan(bar.y)
    expect(bar.y + bar.height).toBeGreaterThan(650)
  }
  await footer.getByRole('button', { name: 'Use pages' }).click()
  await expect(footer.getByRole('button', { name: 'Use scrolling' })).toBeVisible()
  await expect(footer.getByRole('textbox', { name: 'Go to page' })).toBeInViewport()
})
