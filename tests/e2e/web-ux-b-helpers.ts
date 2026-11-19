import { masterOption } from './master-search-helpers';
import { expect, type Page } from '@playwright/test';

export async function fillReceipt(page: Page) {
  await page.goto('/inbound/new');
  await page.getByLabel('供应商', { exact: true }).fill('DEMO-SUPPLIER');
  await masterOption(page, '合成供应商', 'DEMO-SUPPLIER').click();
  await page.getByLabel('仓库', { exact: true }).fill('DEMO-WH');
  await masterOption(page, '合成仓库', 'DEMO-WH').click();
  await page.getByLabel('商品', { exact: true }).fill('ACR-032');
  await page.locator('.ant-select-dropdown:visible .ant-select-item-option').filter({ hasText: 'ACR-032' }).click();
  await page.getByLabel('包数', { exact: true }).fill('1');
  await page.getByLabel('本次总重量（吨）').fill('0.3025');
}
export async function expectRetained(page: Page) {
  await expect(page.getByLabel('包数', { exact: true })).toHaveValue('1');
  await expect(page.getByLabel('本次总重量（吨）')).toHaveValue('0.3025');
}
