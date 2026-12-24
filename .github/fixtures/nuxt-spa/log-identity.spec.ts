import { expect, test } from '@playwright/test'

test('the saved event identity and falsy values survive copy in the log card', async ({ page }) => {
  const event = {
    id: 'log-1', time: '2026-01-01T09:00:00.123456789Z',
    data: {
      message: 'Check identity', id: 'client-1', rawTime: 'source time',
      payload: '{"id":9007199254740993}', cached: 'false', status: 0, nullable: null,
    },
  }
  await page.addInitScript(() => {
    let text = ''
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: async (value: string) => { text = value }, readText: async () => text },
    })
  })
  await page.route('**/fixture-api/seqapi/v1/**', route => route.fulfill({
    json: route.request().url().includes('/events/') ? { event } : { fields: [] },
  }))
  const read = () => page.evaluate(() => navigator.clipboard.readText())
  await page.goto('/seq/logs/log-1')
  for (const [field, value] of [['cached', 'false'], ['status', '0'], ['nullable', 'null']]) {
    const button = page.getByRole('button', { name: 'Copy ' + field + ' value' })
    await button.focus()
    await button.press('Enter')
    await expect.poll(read).toBe(value)
  }
  await page.getByRole('button', { name: 'Copy JSON' }).click()
  expect(JSON.parse(await read())).toEqual({ ...event.data, cached: false, timestamp: event.time, _id: event.id })
})
