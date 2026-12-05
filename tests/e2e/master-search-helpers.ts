import { E2E_WEB_ORIGIN } from '../../scripts/e2e-endpoints';
import { randomUUID } from 'node:crypto';
import { expect, type Page, type Route } from '@playwright/test';
import { masterItemSchema, type MasterItem } from '@wms/contracts';

export const searchOptions = (page: Page) => page.locator('.ant-select-dropdown:visible .ant-select-item-option');
export function masterOption(page: Page, name: string, code?: string) {
  const byName = searchOptions(page).filter({ has: page.getByText(name, { exact: true }) });
  return code ? byName.filter({ has: page.getByText(code, { exact: true }) }) : byName;
}
export const searchPopup = (page: Page) => page.locator('.ant-select-dropdown:visible');

/** P5-0：商品候选按货主过滤，未选货主时商品下拉禁用；主数据下拉用例先选默认货主。 */
export async function selectDemoOwner(page: Page) {
  await page.getByLabel('货主', { exact: true }).fill('DEMO-SUPPLIER');
  await searchOptions(page)
    .filter({ has: page.getByText('合成货主', { exact: true }) })
    .first()
    .click();
  await expect(searchPopup(page)).toHaveCount(0);
  await expect(page.getByLabel('商品', { exact: true }).first()).toBeEnabled();
}

export async function searchProduct(page: Page) {
  const id = randomUUID().slice(0, 8);
  const response = await page.request.post('/api/v1/master/products', {
    headers: { Origin: E2E_WEB_ORIGIN },
    // P2-1：商品按货主 + 品名 + 规格建 SKU；E2E 库的默认货主由 seedDemo 改名为 DEMO-SUPPLIER。
    data: { code: `B6G2-${id}`, name: `腈纶联想验收-${id}`, model: `MX-${id}`, ownerCode: 'DEMO-SUPPLIER' },
  });
  expect(response.ok()).toBe(true);
  return masterItemSchema.parse((await response.json()).data);
}

export function mockProduct(code: string, extra: Partial<MasterItem> = {}): MasterItem {
  return { code, name: `腈纶-${code}`, active: true, inventoryEligible: true, ...extra };
}

export async function masterPage(route: Route, items: MasterItem[]) {
  await route.fulfill({
    json: { code: 'OK', message: '', data: { items, total: items.length, page: 1, pageSize: 20 } },
  });
}
