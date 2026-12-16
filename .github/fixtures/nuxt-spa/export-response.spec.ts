import { expect, test } from '@playwright/test'

test('export shows a bounded HTTP reason and never downloads an error response', async ({ page }) => {
  const downloads: string[] = []
  page.on('download', download => downloads.push(download.suggestedFilename()))
  await page.addInitScript(() => Object.defineProperty(window, 'showSaveFilePicker', { value: undefined }))
  let attempts = 0
  await page.route('**/fixture-api/seqapi/v1/**', route => {
    const endpoint = route.request().url().split('/').at(-1)
    if (endpoint === 'limits') return route.fulfill({ json: { maxExportLimit: 100 } })
    if (endpoint === 'search') return route.fulfill({ json: { events: [] } })
    if (endpoint !== 'export') return route.fulfill({ json: { fields: [] } })
    attempts++
    if (attempts === 1) return route.fulfill({ status: 400, json: { message: 'Offset exceeds the configured limit.' } })
    if (attempts === 2) return route.fulfill({ status: 502, contentType: 'text/html', body: '<h1>Gateway error</h1>' })
    return route.fulfill({ status: 400, json: { message: 'X'.repeat(9000) } })
  })
  await page.goto('/seq?q=sample')
  await page.getByRole('button', { name: 'Export logs' }).click()
  const dialog = page.getByRole('dialog', { name: 'Export logs' })
  const download = dialog.getByRole('button', { name: 'Download JSONL' })
  await download.click()
  await expect(dialog.getByRole('alert')).toHaveText('Export failed (HTTP 400). Offset exceeds the configured limit.')
  await download.click()
  await expect(dialog.getByRole('alert')).toHaveText('Export failed (HTTP 502).')
  await download.click()
  await expect(dialog.getByRole('alert')).toHaveText('Export failed (HTTP 400).')
  expect(downloads).toEqual([])
})
