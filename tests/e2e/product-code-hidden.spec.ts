import { E2E_WEB_ORIGIN } from '../../scripts/e2e-endpoints';
import { randomUUID } from 'node:crypto';
import { expect, type Page } from '@playwright/test';
import { test } from './list-test';
import { confirmReceipt, post } from './inventory-helpers';

const INTERNAL_UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;

async function createProduct(page: Page, name: string): Promise<{ id: string; code: string }> {
  const response = await post(page, '/master/products', {
    ownerCode: 'DEMO-SUPPLIER',
    name,
    model: '1.5dtex * 38mm',
  });
  expect(response.status()).toBe(200);
  const data = (await response.json()).data as { id: string; code: string };
  return data;
}

test('P2-1 T2-1 新建商品的内部 UUID 不出现在库存页与库存流水', async ({ page }) => {
  test.setTimeout(90000);
  const suffix = randomUUID().slice(0, 8);
  const name = `UUID隐藏验收-${suffix}`;
  const product = await createProduct(page, name);
  // 新商品的内部编码就是 UUID 身份，界面任何位置都不应展示。
  expect(product.code).toBe(product.id);
  expect(product.code).toMatch(INTERNAL_UUID);

  const receipt = await post(page, '/inbound', {
    warehouseCode: 'DEMO-WH',
    supplierCode: 'DEMO-SUPPLIER',
    lines: [{ productCode: product.code, packages: 2, weightGrams: 605000 }],
  });
  expect(receipt.status()).toBe(200);
  const receiptId = ((await receipt.json()).data as { id: string }).id;
  await confirmReceipt(page, receiptId);

  // 共享库库存行数超过一页（L3 共享状态），按商品名关键词定位本用例新建的商品；
  // 不放宽 UUID 隐藏断言，只避免依赖新商品恰好落在第一页。
  await page.goto(`/stock/query?product=${encodeURIComponent(name)}`);
  await expect(page.getByText(name, { exact: false }).first()).toBeVisible();
  // 库存概览 / 库存流水 / 「商品编码」列都不得出现内部 UUID。
  await expect(page.getByText(product.code, { exact: true })).toHaveCount(0);
  const bodyText = await page.locator('body').innerText();
  expect(bodyText).not.toMatch(INTERNAL_UUID);

  await page.goto('/stock/query?tab=source');
  await expect(page.getByText(product.code, { exact: true })).toHaveCount(0);
  expect(await page.locator('body').innerText()).not.toMatch(INTERNAL_UUID);
  console.log('P2_1_T2_1_UUID_HIDDEN', JSON.stringify({ product: product.name, uuid: product.code }));
});

test('P2-1 T2-2 商品筛选栏在 1440/1280 不挤压，关键字与外部编码可用', async ({ page }) => {
  test.setTimeout(90000);
  const suffix = randomUUID().slice(0, 8);
  const name = `筛选栏验收-${suffix}`;
  const product = await createProduct(page, name);
  const external = `EXT-${suffix}`;
  const patched = await page.request.patch(`/api/v1/master/products/${product.code}`, {
    headers: { Origin: E2E_WEB_ORIGIN },
    data: { externalCode: external },
  });
  expect(patched.ok()).toBe(true);

  await page.goto('/master-data');
  const keyword = page.getByLabel('搜索基础资料');
  const externalCode = page.getByLabel('外部编码', { exact: true });
  // P23 A 布局：外部编码筛选在「更多筛选」折叠区；按真实入口先展开，再断言其可见/宽度/过滤。
  const moreFilters = page.getByRole('button', { name: '更多筛选', exact: true });
  await moreFilters.click();
  await expect(moreFilters).toHaveAttribute('aria-expanded', 'true');
  for (const width of [1440, 1280]) {
    await page.setViewportSize({ width, height: width === 1440 ? 960 : 800 });
    await page.evaluate(() => window.scrollTo(0, 0));
    await expect(keyword).toBeVisible();
    await expect(externalCode).toBeVisible();
    const keywordBox = await keyword.boundingBox();
    const externalBox = await externalCode.boundingBox();
    console.log('P2_1_T2_2_WIDTHS', JSON.stringify({ width, keyword: keywordBox?.width, external: externalBox?.width }));
    // 挤压会把这些输入压到十几像素，实际不可用；Input.Search 的输入框会比外层窄一个按钮宽。
    expect(keywordBox?.width ?? 0).toBeGreaterThan(120);
    expect(externalBox?.width ?? 0).toBeGreaterThan(80);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
    await page.screenshot({ path: `.local/evidence/p2-1/product-filters-${width}.png`, fullPage: true });
  }
  // 关键字与外部编码都能实际过滤（不是只渲染出来）。
  await keyword.fill(name);
  await keyword.press('Enter');
  await expect(page.getByRole('cell').filter({ hasText: name })).toBeVisible();
  await externalCode.fill(external);
  await externalCode.press('Enter');
  await expect(page.getByRole('cell').filter({ hasText: name })).toBeVisible();
  console.log('P2_1_T2_2_FILTER_BAR', JSON.stringify({ widths: [1440, 1280], external, name }));
});
