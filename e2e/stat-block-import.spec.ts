import { test, expect } from '@playwright/test'

test('a pasted stat block creates live hit points and individually trackable actions', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Add combatant', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: 'Add combatants', exact: true })
  await dialog.getByLabel('STAT BLOCK', { exact: true }).fill(
    'Copper Sentinel\nLarge construct\nAC: 18\nHP: 45 (6d10 + 12)\nSpeed: 25 ft.\nActions\n**Hammer.** Hit: 8 damage.\nBonus Actions\n**Raise Shield.** The sentinel gains cover.',
  )
  await dialog.getByRole('button', { name: 'Add to encounter', exact: true }).click()
  await expect(page.locator('.vitals-label')).toContainText('45 / 45')
  await page.getByLabel('Hit point amount', { exact: true }).fill('8')
  await page.getByRole('button', { name: 'Damage', exact: true }).click()
  await expect(page.locator('.vitals-label')).toContainText('37 / 45')
  const hammer = page.getByRole('button', { name: /Actions Hammer/ })
  await hammer.click()
  await expect(hammer).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByRole('button', { name: /Bonus Actions Raise Shield/ })).toHaveAttribute('aria-pressed', 'false')
})
