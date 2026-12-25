import { randomUUID } from 'node:crypto';
import { expect, type Page } from '@playwright/test';
import { test } from './list-test';
import { confirmReceipt, e2eDatabase, post } from './inventory-helpers';
import { insertStockCell } from '../../scripts/stock-fixture';

async function openApp(page: Page) {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: '工作台', exact: true })).toBeVisible({ timeout: 120000 });
}

async function screenshotWidths(page: Page, name: string) {
  for (const width of [1440, 1280]) {
    await page.setViewportSize({ width, height: 960 });
    await page.evaluate(() => window.scrollTo(0, 0));
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
    await page.screenshot({ path: `.local/evidence/${name}-${width}.png`, fullPage: true, animations: 'disabled' });
  }
}

async function createAggregateCell() {
  const db = e2eDatabase();
  try {
    const suffix = randomUUID().slice(0, 8);
    const code = `RL-${suffix}`;
    const name = `粗位置商品-${suffix}`;
    const owner = String((await db.get('SELECT code FROM master_owners WHERE is_default=1'))?.code);
    await db.run(
      'INSERT INTO master_warehouses(code,name,created_at,updated_at) VALUES(?,?,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3))',
      [code, `粗位置仓-${suffix}`],
    );
    await db.run(
      `INSERT INTO master_products(code,id,owner_code,name,active,created_at,updated_at,source_kind,source_del_flag,inventory_eligible)
       VALUES(?,?,?,?,1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3),'erp-product',0,1)`,
      [code, randomUUID(), owner, name],
    );
    await insertStockCell(db, { warehouseCode: code, ownerCode: owner, productCode: code, packages: 6, tonnes: 1.8 });
    return { warehouseCode: code, warehouseName: `粗位置仓-${suffix}`, productCode: code, productName: name };
  } finally {
    await db.close();
  }
}

async function updateRough(page: Page, scope: ReturnType<Page['locator']>, area: string, trait: string) {
  // P25 §3.1.8：库存查询行「更新粗位置」移入「更多」菜单；全量桶层（stock-bucket-table）仍保留行内按钮。
  const inline = scope.getByRole('button', { name: '更新粗位置', exact: true });
  if ((await inline.count()) > 0) {
    await inline.first().click();
  } else {
    await scope.getByTestId('stock-row-more').click();
    await page.getByRole('menuitem', { name: '更新粗位置', exact: true }).click();
  }
  const drawer = page.locator('.ant-drawer').filter({ hasText: '更新粗位置' });
  await expect(drawer).toBeVisible();
  await expect(drawer.getByText('不建库位档案，不影响库存')).toBeVisible();
  await drawer.getByLabel('区域', { exact: true }).fill(area);
  await drawer.getByLabel('包装特征', { exact: true }).fill(trait);
  // AutoComplete 的候选浮层会遮住保存按钮；先移出焦点收起浮层再提交。
  await drawer.getByLabel('包装特征', { exact: true }).press('Tab');
  const patched = page.waitForResponse(
    (response) =>
      response.request().method() === 'PATCH' && new URL(response.url()).pathname === '/api/v1/stock/rough-location',
  );
  await drawer.getByRole('button', { name: '保存粗位置', exact: true }).click();
  expect((await patched).ok()).toBe(true);
  await expect(drawer).toHaveCount(0);
}

test('库存页粗位置：按包数和吨数登记与按件重登记各自维护、可清空，全部库存展开可见', async ({ page }) => {
  test.setTimeout(240000);
  await openApp(page);
  const cell = await createAggregateCell();

  await page.goto(`/stock?product=${encodeURIComponent(cell.productName)}&layer=aggregate`);
  const row = page.locator('tbody tr[data-row-key]').filter({ hasText: cell.productName });
  await expect(row).toHaveCount(1);
  await expect(row.getByTestId('stock-rough-area')).toHaveText('—');
  await updateRough(page, row, 'B区', '托盘');
  await expect(row.getByTestId('stock-rough-area')).toHaveText('B区');
  await expect(row.getByTestId('stock-packaging-trait')).toHaveText('托盘');

  const db = e2eDatabase();
  try {
    const stock = await db.get(
      'SELECT rough_area,packaging_trait,rough_location_updated_at,packages FROM stock_aggregate WHERE warehouse_code=? AND product_code=?',
      [cell.warehouseCode, cell.productCode],
    );
    expect(String(stock?.rough_area)).toBe('B区');
    expect(String(stock?.packaging_trait)).toBe('托盘');
    expect(stock?.rough_location_updated_at).not.toBeNull();
    expect(Number(stock?.packages)).toBe(6);
  } finally {
    await db.close();
  }

  // 全部库存合并视图不显示两列；展开分层明细可见按包数和吨数登记值并可维护。
  await page.goto(`/stock?product=${encodeURIComponent(cell.productName)}`);
  const merged = page.locator('tbody tr[data-row-key]').filter({ hasText: cell.productName });
  await expect(merged.getByTestId('stock-rough-area')).toHaveCount(0);
  await merged.getByRole('button', { name: '展开最近流水' }).click();
  await expect(page.getByTestId('stock-layer-rough-aggregate')).toContainText('B区');
  await expect(page.getByTestId('stock-layer-rough-aggregate')).toContainText('托盘');

  // 按件重登记：同一商品按件重入库后桶行独立维护自己的区域/包装特征。
  const suffix = randomUUID().slice(0, 8);
  const warehouse = await post(page, '/master/warehouses', { name: `桶粗位置仓-${suffix}` });
  const warehouseCode = ((await warehouse.json()).data as { code: string }).code;
  const product = await post(page, '/master/products', {
    ownerCode: 'DEMO-SUPPLIER',
    name: `桶粗位置商品-${suffix}`,
    model: '1.5dtex * 38mm',
  });
  const productId = ((await product.json()).data as { id: string }).id;
  const created = await post(page, '/inbound', {
    warehouseCode,
    supplierCode: 'DEMO-SUPPLIER',
    lines: [
      {
        productCode: productId,
        packages: 2,
        weightGrams: 611000,
        measureMode: 'piece_weight',
        pieceWeightsGrams: [305500, 305500],
      },
    ],
  });
  const receiptId = ((await created.json()).data as { id: string }).id;
  await confirmReceipt(page, receiptId);
  await page.goto(`/stock?product=${encodeURIComponent(`桶粗位置商品-${suffix}`)}&layer=bucket`);
  const bucketRow = page
    .locator('tbody tr[data-row-key]')
    .filter({ hasText: `桶粗位置商品-${suffix}` })
    .first();
  await expect(bucketRow).toBeVisible();
  await expect(bucketRow.getByTestId('stock-bucket-rough-area')).toHaveText('—');
  await updateRough(page, bucketRow, 'C区', '编织袋');
  await expect(bucketRow.getByTestId('stock-bucket-rough-area')).toHaveText('C区');
  await expect(bucketRow.getByTestId('stock-bucket-packaging-trait')).toHaveText('编织袋');

  // 清空：显式空值把区域/包装特征恢复为未填写，数量不变。
  await updateRough(page, bucketRow, '', '');
  await expect(bucketRow.getByTestId('stock-bucket-rough-area')).toHaveText('—');
  await expect(bucketRow.getByTestId('stock-bucket-packaging-trait')).toHaveText('—');
  await screenshotWidths(page, 'p3-0e-stock-rough-location');

  console.log('P3_0E_WEB_ROUGH', JSON.stringify({ aggregate: 'B区/托盘', bucket: 'C区/编织袋', cleared: true }));
});
