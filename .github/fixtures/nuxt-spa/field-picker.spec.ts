import { expect, test, type Request } from '@playwright/test'

test('CSV preserves typed field names alongside matching suggestions', async ({ page }) => {
  const exports: Request[] = []
  await page.addInitScript(() => Object.defineProperty(window, 'showSaveFilePicker', { value: undefined }))
  await page.route('**/fixture-api/seqapi/v1/**', route => {
    switch (new URL(route.request().url()).pathname.split('/').pop()) {
      case 'limits': return route.fulfill({ json: { maxExportLimit: 50 } })
      case 'fields': return route.fulfill({ json: { fields: [{ name: 'hostname', type: 'keyword' }] } })
      case 'pinned': return route.fulfill({ json: { fields: [] } })
      case 'search': return route.fulfill({ json: { events: [
        { id: 'one', time: '2026-03-01T10:01:00Z', data: { message: 'CSV fixture', hostname: 'server' } },
      ] } })
      case 'export':
        exports.push(route.request())
        return route.fulfill({ body: 'host,HOST,hostname\n,,server\n', contentType: 'text/csv' })
      default: return route.fulfill({ status: 404 })
    }
  })

  await page.goto('/seq?q=csv')
  await page.getByRole('button', { name: 'Export logs' }).click()
  const dialog = page.getByRole('dialog', { name: 'Export logs' })
  await dialog.getByLabel('CSV', { exact: true }).check()
  for (const name of ['timestamp', 'level', 'message']) await dialog.getByLabel('Remove ' + name).click()
  const field = dialog.getByRole('combobox', { name: 'CSV fields' })
  const suggestion = dialog.getByRole('option', { name: 'hostname', exact: true })

  await field.fill('host')
  await expect(dialog.getByRole('option', { name: 'Add “host”' })).toBeVisible()
  await expect(suggestion).toBeVisible()
  await field.press('Enter')
  await expect(dialog.getByLabel('Remove host', { exact: true })).toBeVisible()
  await field.fill(' host ')
  await field.press('Enter')
  await expect(dialog.getByText('Already selected')).toBeVisible()
  await field.fill('HOST')
  await field.press('Enter')
  await expect(dialog.getByLabel('Remove HOST', { exact: true })).toBeVisible()

  await field.fill('hostname')
  await expect(dialog.getByRole('option')).toHaveCount(1)
  await expect(suggestion).toBeVisible()
  await field.press('Enter')
  await dialog.getByLabel('Remove hostname', { exact: true }).click()
  await field.fill('NAME')
  await suggestion.click()
  await expect(dialog.getByLabel('Remove hostname', { exact: true })).toBeVisible()
  expect(exports).toHaveLength(0)

  await dialog.getByRole('button', { name: 'Download CSV' }).click()
  await expect(dialog).toHaveCount(0)
  expect(exports).toHaveLength(1)
  expect(exports[0].postDataJSON()).toMatchObject({ format: 'csv', fields: ['host', 'HOST', 'hostname'] })
})
