import { test, expect } from '@playwright/test';
import { loginAdmin, a11yViolations } from './helpers.js';

test('login do admin leva ao painel e exibe as métricas', async ({ page }) => {
  await loginAdmin(page);
  await expect(page.locator('.metric-card').first()).toBeVisible();
});

test('login com senha errada não entra', async ({ page }) => {
  await page.goto('/#/admin-login');
  await page.fill('input[type=email]', 'admin@marmitaflow.com');
  await page.fill('input[type=password]', 'errada');
  await page.locator('form button[type=submit]').click();
  await expect(page).toHaveURL(/admin-login/);
});

test('cozinha abre autenticada e sem violações de contraste', async ({ page }) => {
  await loginAdmin(page);
  await page.goto('/#/cozinha/marmita-flow');
  await expect(page.locator('.kds-container')).toBeVisible();
  expect(await a11yViolations(page)).toEqual([]);
});

test('painel admin sem violações de contraste', async ({ page }) => {
  await loginAdmin(page);
  await page.waitForLoadState('networkidle');
  expect(await a11yViolations(page)).toEqual([]);
});
