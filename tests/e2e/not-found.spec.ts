import { expect } from '@playwright/test';
import { test } from './list-test';

const unknown = '/unknown-bookmark-f13';

test('F13 坏书签 404 提供返回工作台且不套管理外壳', async ({ page }) => {
  await page.goto(unknown);
  await expect(page.getByText('页面不存在', { exact: true })).toBeVisible();
  await expect(page.locator('.app-header-breadcrumbs')).toHaveCount(0);
  await expect(page.getByRole('link', { name: '返回工作台', exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: /登\s*录/ })).toBeVisible();
  await page.getByRole('link', { name: '返回工作台', exact: true }).click();
  await expect(page).toHaveURL('/');
  await expect(page.getByTestId('workbench-content')).toBeVisible();
});

test('F13 匿名 404 的登录出口可用', async ({ page, context }) => {
  await context.clearCookies();
  await page.goto(unknown);
  await expect(page.getByText('页面不存在', { exact: true })).toBeVisible();
  await page.getByRole('link', { name: /登\s*录/ }).click();
  await expect(page).toHaveURL('/user/login');
  await expect(page.getByLabel('用户名', { exact: true })).toBeVisible();
});
