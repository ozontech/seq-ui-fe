import { expect, test } from '@playwright/test'

const from = '2026-01-01T23:00:00.000Z'
const to = '2026-01-01T23:45:00.000Z'
const payload = '{"nested":[{"id":9007199254740993,"link":"https://example.org/docs"}]}'
const service = 'api "west"'
const controlClause = 'detail:"a\\tb\\r\\nc\\*"'
const event = {
  id: 'identity-one', time: '2026-01-01T23:01:02.123456789Z',
  data: {
    message: 'First event', service, level: 'error', flag: false, empty: '', payload, detail: 'a\tb\r\nc*',
    site: 'https://example.org/docs', unsafe: 'javascript:alert(1)',
  },
}
const second = {
  id: 'identity-two', time: '2026-01-01T23:01:02.123456788Z',
  data: { message: 'Second event', flag: 0 },
}
const fields = [
  { name: 'service', type: 'keyword' }, { name: 'level', type: 'keyword' }, { name: 'message', type: 'text' },
  { name: 'detail', type: 'keyword' },
]

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('seq-ui:timezone', 'Asia/Tokyo')
    localStorage.setItem('seq-ui:columns', 'site')
    let text = 'not copied'
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: async (value: string) => { text = value }, readText: async () => text },
    })
  })
  await page.route('**/fixture-api/seqapi/v1/**', route => {
    const endpoint = new URL(route.request().url()).pathname.split('/').pop()
    switch (endpoint) {
      case 'fields': return route.fulfill({ json: { fields } })
      case 'pinned': return route.fulfill({ json: { fields: [] } })
      case 'limits': return route.fulfill({ json: { maxSearchLimit: 100 } })
      case 'search': return route.fulfill({ json: { events: [event, second], total: '2' } })
      case event.id: return route.fulfill({ json: { event } })
      default: return route.fulfill({ json: {} })
    }
  })
})

test('shared columns, a separate search and service errors keep the draft and applied window intact', async ({ page }) => {
  const calls: string[] = []
  page.on('request', r => { if (r.url().endsWith('/search')) calls.push(r.url()) })
  await page.goto('/seq?q=applied&from=' + from + '&to=' + to + '&env=test&columns=level,service,level#keep')
  const headers = page.locator('thead th').filter({ hasText: /^(level|service|site)$/ })
  await expect(headers).toHaveText(['level', 'service'])
  expect(await page.evaluate(() => localStorage.getItem('seq-ui:columns'))).toBe('site')
  const editor = page.locator('.cm-content')
  await editor.press('ControlOrMeta+a')
  await page.keyboard.insertText('pending draft')
  await page.getByText('First event', { exact: true }).click()
  await page.getByRole('button', { name: 'Actions for service', exact: true }).click()
  await page.getByRole('menuitem', { name: 'Move column to start' }).click()
  await expect(headers).toHaveText(['service', 'level'])
  await expect(page).toHaveURL(url => url.searchParams.get('columns') === 'service,level' && url.hash === '#keep')
  await page.getByRole('button', { name: 'Actions for service', exact: true }).click()
  const separate = page.getByRole('menuitem', { name: 'Search for service in a new tab' })
  await expect(separate).toHaveAttribute('target', '_blank')
  const url = new URL((await separate.getAttribute('href'))!, page.url())
  expect(url.pathname).toMatch(/^\/seq\/?$/)
  expect(Object.fromEntries(url.searchParams)).toEqual({ q: 'service:"api \\"west\\""', from, to, env: 'test' })
  const popup = page.waitForEvent('popup')
  await separate.press('Enter')
  const search = await popup
  await expect(search).toHaveURL(url.href)
  await search.close()
  await page.getByRole('button', { name: 'Actions for message', exact: true }).click()
  await expect(page.getByRole('menuitem', { name: 'Search for message in a new tab' })).toHaveCount(0)
  await page.keyboard.press('Escape')
  const errors = page.getByRole('link', { name: 'Service errors' })
  await expect(errors).toHaveAttribute('target', '_blank')
  const link = new URL((await errors.getAttribute('href'))!, page.url())
  expect(link.pathname).toEqual('/seq/error-groups')
  expect(Object.fromEntries(link.searchParams)).toEqual({ service, env: 'test' })
  await expect(editor).toHaveText('pending draft')
  await page.getByRole('button', { name: 'Actions for detail' }).click()
  const condition = page.getByRole('menuitem', { name: 'Search for detail in a new tab' })
  expect(new URL((await condition.getAttribute('href'))!, page.url()).searchParams.get('q')).toBe(controlClause)
  await page.getByRole('menuitem', { name: 'Add detail to query' }).click()
  await expect(editor).toHaveText('pending draft AND ' + controlClause)
  expect(calls).toHaveLength(1)
})

test('log details separate and shade system fields after all user fields', async ({ page }) => {
  await page.route('**/seqapi/v1/fields', route => route.fulfill({ json: {
    fields, system_fields: [{ name: 'origin', type: 'keyword' }],
  } }))
  await page.route('**/seqapi/v1/search', route => route.fulfill({ json: {
    events: [{ ...event, data: { origin: 'gateway', message: 'Mixed fields', _custom: 'user', id: 'local' } }],
    total: '1',
  } }))
  await page.goto('/seq?q=applied')
  await page.getByText('Mixed fields', { exact: true }).click()

  const separator = page.getByRole('separator')
  const system = page.getByRole('group', { name: 'System fields' })
  await expect(separator).toBeVisible()
  await expect(page.getByText(/^(message|_custom|id|origin|_id|timestamp):$/).or(separator))
    .toHaveText(['message:', '_custom:', 'id:', '', 'origin:', '_id:', 'timestamp:'])
  await expect(system.getByText(/:$/)).toHaveText(['origin:', '_id:', 'timestamp:'])
  await expect(system).not.toHaveCSS('background-color', 'rgba(0, 0, 0, 0)')
})

test('a standalone card opens nested JSON without losing digits and links only web URLs', async ({ page }) => {
  await page.goto('/seq/logs/' + event.id)
  await expect(page.getByRole('link', { name: 'Service errors' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'https://example.org/docs', exact: true })).toBeVisible()
  await expect(page.getByRole('link', { name: /javascript:/ })).toHaveCount(0)
  await page.getByRole('button', { name: 'nested JSON' }).click()
  await page.getByRole('button', { name: '0 JSON' }).click()
  await expect(page.getByText('9007199254740993', { exact: true })).toBeVisible()
  await expect(page.locator('a[href="https://example.org/docs"]')).toHaveCount(2)
  await page.getByRole('button', { name: 'payload JSON' }).click()
  await expect(page.getByText('9007199254740993', { exact: true })).toHaveCount(0)
  await page.getByRole('button', { name: 'Copy payload value' }).click()
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(payload)
})

test('selected zone is consistent and each comparison cell copies the original value', async ({ page }) => {
  await page.goto('/seq?q=applied')
  await expect(page.locator('tbody tr').first()).toContainText('2026-01-02 08:01:02.123456789')
  await page.getByText('First event', { exact: true }).click()
  await expect(page.locator('time[datetime="' + event.time + '"]')).toHaveText('2026-01-02 08:01:02.123456789')
  await page.getByRole('button', { name: 'Compare ' + event.id }).click()
  await page.getByRole('button', { name: 'Compare ' + second.id }).click()
  const dialog = page.getByRole('dialog', { name: 'Compare logs' })
  await expect(dialog).toContainText('2026-01-02 08:01:02.123456789')
  await expect(dialog).toContainText('2026-01-02 08:01:02.123456788')
  const read = () => page.evaluate(() => navigator.clipboard.readText())
  for (const [key, side, expected] of [
    ['flag', 'first', 'false'], ['flag', 'second', '0'], ['empty', 'first', ''],
    ['timestamp', 'first', event.time], ['payload', 'first', payload],
  ]) {
    await dialog.getByRole('button', { name: 'Copy ' + key + ' from ' + side + ' log' }).click()
    await expect.poll(read).toBe(expected)
  }
  await expect(dialog.getByRole('button', { name: 'Copy empty from second log' })).toHaveCount(0)
})

test('a saved row opens independent refined requests without live or background execution', async ({ page }) => {
  const calls: string[] = []
  page.on('request', r => {
    if (r.method() === 'POST') calls.push(new URL(r.url()).pathname.split('/').pop()!)
  })
  await page.route('**/async_search/fetch', route => route.fulfill({ json: {
    status: 'done', progress: 1, disk_usage: '12', started_at: from, expires_at: '2099-01-01T00:00:00Z',
    request: { query: 'a OR b', from, to, size: 42, retention: '48h', with_docs: true },
    response: { events: [event], total: '1' },
  } }))
  await page.goto('/seq/delayed-requests/7f1dc04e-7b6f-4dc5-8ecc-000000000001?signedIn=1')
  await page.getByText('First event', { exact: true }).click()
  await expect(page.getByRole('button', { name: 'Actions for timestamp' })).toHaveCount(0)
  await page.getByRole('button', { name: 'Actions for payload' }).click()
  await expect(page.getByRole('menuitem', { name: 'Add payload to query' })).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect(page.getByRole('button', { name: 'Copy payload value' })).toBeAttached()
  const dialog = page.getByRole('dialog', { name: 'New delayed request' })
  await page.getByRole('button', { name: 'Actions for detail' }).click()
  await page.getByRole('menuitem', { name: 'Exclude detail from query' }).click()
  await expect(dialog.locator('.cm-content')).toHaveText('(a OR b) AND NOT ' + controlClause)
  await dialog.getByRole('button', { name: 'Cancel' }).click()
  await expect(dialog).toHaveCount(0)
  for (const [action, prefix] of [['Add service to query', ''], ['Exclude service from query', 'NOT ']]) {
    await page.getByRole('button', { name: 'Actions for service', exact: true }).click()
    await page.getByRole('menuitem', { name: action }).click()
    await expect(dialog.locator('.cm-content')).toHaveText('(a OR b) AND ' + prefix + 'service:"api \\"west\\""')
    await expect(dialog.getByLabel('Retention (days)')).toHaveValue('2')
    await dialog.getByRole('button', { name: 'Cancel' }).click()
    await expect(dialog).toHaveCount(0)
  }
  await page.getByRole('button', { name: 'Actions for service', exact: true }).click()
  await page.getByRole('menuitem', { name: 'Show top values' }).click()
  await expect(dialog.locator('.cm-content')).toHaveText('a OR b')
  await expect(dialog.getByText('count (service)', { exact: true })).toBeVisible()
  await dialog.getByRole('button', { name: 'Cancel' }).click()
  await expect(dialog).toHaveCount(0)
  await expect(page.getByText('First event', { exact: true }).first()).toBeVisible()
  expect(calls).toEqual(['fetch'])
})
