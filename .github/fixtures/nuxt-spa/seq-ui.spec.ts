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

test('a direct log URL renders the host field and preserves the default fields', async ({ page }) => {
  const requests: string[] = []
  page.on('request', (request) => {
    const path = new URL(request.url()).pathname
    if (path.endsWith('/search') || path.includes('/events/')) requests.push(path)
  })
  await page.goto('/seq/logs/event-1')

  await expect(page.getByRole('link', { name: 'trace-1' })).toHaveAttribute('href', '/traces/trace-1')
  await expect(page.getByText('Fixture log', { exact: true })).toBeVisible()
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

  test('sorting and retrying a failed next batch keep the applied query and time window', async ({ page }) => {
    const searches = trackSearches(page)
    let fail = true
    await page.route('**/seqapi/v1/search', route => {
      const { offset, limit } = route.request().postDataJSON()
      if (offset > 0 && fail) {
        fail = false
        return route.abort('failed')
      }
      const events = Array.from({ length: offset ? 1 : limit }, (_, index) => ({
        ...event,
        id: String(offset + index),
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
    expect(searches.map(request => request.postDataJSON().offset)).toEqual([0, 0, limit, limit])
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
    await page.route('**/seqapi/v1/aggregation', route => route.fulfill({ json: { aggregations: [{ buckets: [] }] } }))
    const editor = page.locator('.cm-content')
    await editor.press('ControlOrMeta+a')
    await page.keyboard.insertText('new')
    await editor.press('Enter')
    await expect(page.getByText(result('new'))).toBeVisible()
    await expect.poll(() => old.every(request => failed.includes(request))).toBe(true)
    await expect(page.getByRole('alert')).toHaveCount(0)
    await expect(page.locator('[data-sonner-toast]')).toHaveCount(0)
    expect(errors).toEqual([])
  })

  test('a pending separate histogram survives sorting and is not requested with the rows', async ({ page }) => {
    const searches = trackSearches(page)
    const held: Route[] = []
    await page.route('**/seqapi/v1/histogram', route => { held.push(route) })
    await page.goto('/seq?q=first')
    await expect(page.getByText(result('first'))).toBeVisible()
    await page.getByText('Add widget').click()
    await page.getByText('Histogram', { exact: true }).click()
    await expect(page.getByText('Loading histogram…')).toBeVisible()
    await page.locator('thead svg.cursor-pointer').first().click()
    await expect.poll(() => searches.length).toBe(2)
    await expect(page.getByText(result('first'))).toBeVisible()
    const { from, to } = searches[0].postDataJSON()
    expect(searches[1].postDataJSON()).toMatchObject({ from, to, order: 'asc' })
    expect(searches[1].postDataJSON().histogram).toBeUndefined()
    await expect(page.getByText('Loading histogram…')).toBeVisible()
    expect(held).toHaveLength(1)
    await held[0].fulfill({ json: { histogram: { buckets: [] } } })
    await expect(page.getByText('No histogram data.')).toBeVisible()
  })

  test('a new run cancels a pending next batch and clears expanded rows and warnings', async ({ page }) => {
    const searches = trackSearches(page)
    await page.route('**/seqapi/v1/search', route => {
      const { offset, limit, query } = route.request().postDataJSON()
      if (query !== 'first') return route.fallback()
      if (offset > 0) return
      const events = Array.from({ length: limit }, (_, index) => ({
        ...event,
        id: String(index),
        data: { message: `Old row ${index}` },
      }))
      return route.fulfill({ json: { events, partialResponse: true } })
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
    await expect(page.getByText('Only partial results are available.')).toBeVisible()
    await expect(page.getByRole('cell', { name: 'Old row 0', exact: true })).toBeAttached()
    const { from, to, limit } = searches[0].postDataJSON()
    expect(request.postDataJSON()).toMatchObject({ query: 'first', offset: limit, from, to })

    const cancelled = page.waitForEvent('requestfailed', failed => failed === request)
    await page.getByRole('button', { name: 'Search', exact: true }).click()
    await cancelled
    await expect(page.getByText(result('second'))).toBeVisible()
    await expect(page.getByText('Only partial results are available.')).toHaveCount(0)
    await expect(page.getByText('Loading more logs…')).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Open in new tab' })).toHaveCount(0)
    await expect(page.getByRole('alert')).toHaveCount(0)
    expect(searches.map(request => request.postDataJSON().offset)).toEqual([0, limit, 0])
  })
})
