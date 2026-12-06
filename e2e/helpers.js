import { expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

export const ADMIN = { email: 'admin@marmitaflow.com', password: '123456' };

export async function loginAdmin(page) {
  await page.goto('/#/admin-login');
  await page.fill('input[type=email]', ADMIN.email);
  await page.fill('input[type=password]', ADMIN.password);
  await page.locator('form button[type=submit]').click();
  await expect(page).toHaveURL(/#\/admin$/);
}

export async function a11yViolations(page, rules = ['color-contrast']) {
  const result = await new AxeBuilder({ page }).withRules(rules).analyze();
  return result.violations.map(v => `${v.id}: ${v.nodes.map(n => n.target.join(' ')).join(', ')}`);
}
