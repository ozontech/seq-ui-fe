import { expect, test } from '@playwright/test'

test('progress distinguishes unknown, zero and bounded values', async ({ page }) => {
  await page.goto('/ui-kit')
  const bar = page.getByRole('progressbar', { name: 'Export' })
  await expect(bar).toBeVisible()
  await expect(bar).not.toHaveAttribute('aria-valuenow')
  await expect(bar).toHaveAttribute('aria-valuemax', '4')
  for (const value of [0, 1, 2, 3, 4, 4]) {
    await page.getByRole('button', { name: 'Advance' }).click()
    await expect(bar).toHaveAttribute('aria-valuenow', String(value))
  }
})

test('the confirmation dialog emits one outcome and restores focus', async ({ page }) => {
  await page.goto('/ui-kit')
  const trigger = page.getByRole('button', { name: 'Stop export' })
  const dialog = page.getByRole('alertdialog', { name: 'Stop export?' })
  const cancel = dialog.getByRole('button', { name: 'Cancel' })
  const actions: string[] = []
  for (const choice of ['Escape', 'Cancel', 'Stop']) {
    await trigger.click()
    await expect(dialog).toHaveAccessibleDescription('Your download will be cancelled.')
    await expect(cancel).toBeFocused()
    if (choice === 'Escape') await page.keyboard.press('Escape')
    else await dialog.getByRole('button', { name: choice }).click()
    actions.push(choice === 'Stop' ? 'confirm' : 'cancel')
    await expect(dialog).toHaveCount(0)
    await expect(trigger).toBeFocused()
    await expect(page.locator('output')).toHaveText(actions.join(','))
  }
})
