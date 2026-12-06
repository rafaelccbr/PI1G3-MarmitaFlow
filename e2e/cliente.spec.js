import { test, expect } from '@playwright/test';
import { a11yViolations } from './helpers.js';

const MENU = '/#/cardapio/marmita-flow';

test('cardápio carrega com pratos e sem erros de console', async ({ page }) => {
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => m.type() === 'error' && errors.push(m.text()));
  await page.goto(MENU);
  await expect(page.locator('.btn-add-dish').first()).toBeVisible();
  expect(errors).toEqual([]);
});

test('painel de compra é um diálogo: foco, Esc e restauração de foco', async ({ page }) => {
  await page.goto(MENU);
  const trigger = page.locator('.btn-add-dish').first();
  await trigger.click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await page.keyboard.press('Tab');
  await expect(dialog.locator(':focus')).toHaveCount(1);
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(trigger).toBeFocused();
});

test('toast aparece sem quebrar a página', async ({ page }) => {
  await page.goto(MENU);
  await page.locator('.btn-add-dish').first().click();
  await page.getByRole('dialog').waitFor();
  await page.evaluate(async () => (await import('/src/ui.js')).showToast('teste'));
  await expect(page.locator('.toast-notice')).toBeVisible();
});

for (const scheme of ['light', 'dark']) {
  test(`contraste sem violações (${scheme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    for (const hash of ['/#/', MENU, '/#/sobre', '/#/admin-login']) {
      await page.goto(hash);
      await page.waitForLoadState('networkidle');
      expect(await a11yViolations(page), hash).toEqual([]);
    }
  });
}
