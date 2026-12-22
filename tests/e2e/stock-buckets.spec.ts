import { randomUUID } from 'node:crypto';
import { expect, type Locator, type Page } from '@playwright/test';
import { tonnes } from '@wms/contracts';
import { test } from './list-test';
import { confirmReceipt, post } from './inventory-helpers';

interface Product {
  id: string;
  name: string;
}

async function chooseMaster(page: Page, scope: Locator, label: string, text: string) {
  const input = scope.getByLabel(label, { exact: true });
  await input.click();
  await input.fill(text);
  const option = page.locator('.ant-select-item-option').filter({ hasText: text }).first();
  await expect(option).toBeVisible();
  await option.click();
  await page.keyboard.press('Escape');
}

async function openApp(page: Page) {
  // 先打开工作台，等 Umi dev server 编译完成并挂上 /api 代理再走接口，避免首个请求被 SPA 回退成 HTML。
  await page.goto('/');
  await expect(page.getByRole('heading', { name: '工作台', exact: true })).toBeVisible({ timeout: 120000 });
}

async function createProduct(page: Page, name: string): Promise<Product> {
  const response = await post(page, '/master/products', {
    ownerCode: 'DEMO-SUPPLIER',
    name,
    model: '1.5dtex * 38mm',
  });
  expect(response.status()).toBe(200);
  return (await response.json()).data as Product;
}

async function createBatch(page: Page, productId: string, batchNo: string) {
  const response = await post(page, '/master/batches', {
    ownerCode: 'DEMO-SUPPLIER',
    productId,
    batchNo,
  });
  expect(response.status()).toBe(200);
  return (await response.json()).data as { id: string; batchNo: string };
}
async function createWarehouse(page: Page, name: string): Promise<{ code: string; name: string }> {
  const response = await post(page, '/master/warehouses', { name });
  expect(response.status()).toBe(200);
  return (await response.json()).data as { code: string; name: string };
}

async function screenshotWidths(page: Page, name: string) {
  for (const width of [1440, 1280]) {
    await page.setViewportSize({ width, height: 960 });
    await page.evaluate(() => window.scrollTo(0, 0));
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
    await page.screenshot({ path: `.local/evidence/${name}-${width}.png`, fullPage: true, animations: 'disabled' });
  }
}

test('库存页按件重登记：按件重确认入库后按层展示实桶、型号/批号/等级/件重/件数/吨，且只读', async ({ page }) => {
  test.setTimeout(180000);
  await openApp(page);
  const suffix = randomUUID().slice(0, 8);
  const product = await createProduct(page, `看桶-${suffix}`);
  const batch = await createBatch(page, product.id, `K-${suffix}`);
  // 独立仓库：避免件重桶触发其他用例（如 DEMO-WH 盘点守卫）的共享数据污染。
  const warehouse = await createWarehouse(page, `看桶仓-${suffix}`);

  const created = await post(page, '/inbound', {
    warehouseCode: warehouse.code,
    supplierCode: 'DEMO-SUPPLIER',
    lines: [
      {
        productCode: product.id,
        packages: 2,
        weightGrams: 611000,
        measureMode: 'piece_weight',
        batchId: batch.id,
        grade: '优等品',
        pieceWeightsGrams: [305500, 305500],
      },
    ],
  });
  expect(created.status()).toBe(200);
  const receiptId = (await created.json()).data.id as string;
  const confirmed = page.waitForResponse(
    (response) =>
      response.request().method() === 'POST' && new URL(response.url()).pathname === `/api/v1/inbound/${receiptId}/confirm`,
  );
  await confirmReceipt(page, receiptId);
  expect((await confirmed).ok()).toBe(true);

  // 按包数和吨数登记视图：同一筛选范围下按包数和吨数登记与按件重登记分列并标层名，合计 = 聚合 + 桶（1 件 = 1 包）。
  await page.goto(`/stock?product=${encodeURIComponent(product.name)}`);
  await expect(page.getByTestId('stock-subtotal-packages')).toHaveText('0');
  await expect(page.getByTestId('stock-subtotal-tonnes')).toHaveText(tonnes(0));
  await expect(page.getByTestId('stock-bucket-subtotal-pieces')).toHaveText('2');
  await expect(page.getByTestId('stock-bucket-subtotal-tonnes')).toHaveText(tonnes(611000));
  await expect(page.getByTestId('stock-total-packages')).toHaveText('2');
  await expect(page.getByTestId('stock-total-tonnes')).toHaveText(tonnes(611000));
  await expect(page.getByTestId('stock-layer-hint')).toContainText('合计包括两种计量方式');
  await screenshotWidths(page, 'p3-3b1-stock-layers');

  // 切到按件重登记：同一路由页内 Segmented 切换，不新增路由/侧栏；筛选条件保留。
  await page.getByRole('radiogroup', { name: '库存计量方式视图' }).getByText('按件重登记', { exact: true }).click();
  await expect(page).toHaveURL(/\/stock\/query\?.*layer=bucket/);
  await expect(page.getByTestId('stock-bucket-layer')).toBeVisible();
  const rows = page.getByTestId('stock-bucket-table').locator('tbody tr[data-row-key]');
  await expect(rows).toHaveCount(1);
  const row = rows.filter({ hasText: product.name });
  await expect(row).toBeVisible();
  await expect(row).toContainText('1.5dtex * 38mm');
  await expect(row).toContainText(batch.batchNo);
  await expect(row).toContainText('优等品');
  await expect(row.getByTestId('stock-bucket-piece-weight')).toHaveText('305.5 kg');
  await expect(row.getByTestId('stock-bucket-pieces')).toHaveText('2');
  await expect(row.getByTestId('stock-bucket-tonnes')).toHaveText(tonnes(611000));
  await expect(page.getByTestId('stock-bucket-summary-pieces')).toHaveText('2');
  await expect(page.getByTestId('stock-bucket-summary-tonnes')).toHaveText(tonnes(611000));
  await expect(page.getByTestId('stock-bucket-shadow-hint')).toContainText('临时记录不计入合计');
  // 桶层只提供管理员「调整件数」；出库扣桶在出库单确认、聚合库存调整仍走按包数和吨数登记。
  await expect(page.getByRole('columnheader', { name: '操作' })).toHaveCount(1);
  await expect(page.getByRole('button', { name: '调整件数', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: /扣\s*桶|调整库存|出\s*库/ })).toHaveCount(0);

  // 排序/翻页等列表交互仍留在桶层视图（layer 参数不丢）。
  await page.getByRole('columnheader', { name: /单件重量/ }).click();
  await expect(page).toHaveURL(/sortBy=pieceWeightGrams/);
  await expect(page).toHaveURL(/layer=bucket/);
  await expect(page.getByTestId('stock-bucket-pieces')).toHaveText('2');

  // P3-3b1 t6 F4：报表 drilldown 的 warehouseCodes/productCode 进入桶查询（同一筛选不丢失）。
  await page.goto(
    `/stock?warehouseCodes=${encodeURIComponent(warehouse.code)}&productCode=${encodeURIComponent(product.id)}&layer=bucket`,
  );
  await expect(page.getByTestId('stock-bucket-table').locator('tbody tr[data-row-key]')).toHaveCount(1);
  await expect(page.getByTestId('stock-bucket-table')).toContainText(product.name);

  // 具体件重筛选按 0.1kg 输入（305.5 kg → 305500 克）；不存在的件重显示空态。
  // 显式限定本用例的商品/仓库：其他 E2E 也可能产生 306kg 桶；不加范围会命中他批数据，
  // 把「本商品无该件重」误判成全局空态（P3-3b2a L3 R1 失败根因，测试隔离修正）。
  // V03：商品单选移入高级筛选；URL 的 productCode 回填到高级筛选并应用保留。
  await page.getByTestId('stock-advanced-open').click();
  const advanced = page.getByTestId('stock-advanced-filters');
  await expect(advanced).toBeVisible();
  await expect(advanced.getByLabel('商品', { exact: true })).toBeVisible();
  // antd 6 单选 showSearch 的已选值渲染在 .ant-select-content（无 selection-item/content-value 子节点）；断言完整商品标签可见。
  const selectedProduct = advanced.locator('.ant-select-content').filter({ hasText: product.name });
  await expect(selectedProduct).toBeVisible();
  await expect(selectedProduct).toContainText('1.5dtex * 38mm');
  await page.getByTestId('stock-advanced-apply').click();
  await expect(advanced).toBeHidden();
  // 应用时高级筛选参数未变（URL 已是 productCode/layer=bucket），产品按 no-op 处理不发新列表请求；
  // 不再等待无意义请求，改断言弹层关闭、URL/筛选保持与桶层列表仍可见。
  expect(new URL(page.url()).searchParams.get('productCode')).toBe(product.id);
  expect(new URL(page.url()).searchParams.get('warehouseCodes')).toBe(warehouse.code);
  expect(new URL(page.url()).searchParams.get('layer')).toBe('bucket');
  await expect(page.getByTestId('stock-bucket-table')).toContainText(product.name);
  await chooseMaster(page, page.getByTestId('list-filters'), '仓库', warehouse.name);
  await page.getByLabel('单件重量', { exact: true }).fill('306');
  await page.getByTestId('list-filters').getByRole('button', { name: /查\s*询/ }).click();
  await expect(page.getByText('没有符合条件的件重库存，请修改或重置筛选条件。')).toBeVisible();
  await page.getByLabel('单件重量', { exact: true }).fill('305.5');
  await page.getByTestId('list-filters').getByRole('button', { name: /查\s*询/ }).click();
  await expect(page.getByTestId('stock-bucket-pieces')).toHaveText('2');

  await screenshotWidths(page, 'p3-3b1-stock-buckets');
  // P3-3b1 t6 F3：完整时间线在流水页展示层标记与件数/克重，桶入库不再显示 0 包/0 吨。
  const today = new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 10);
  await page.goto(
    `/reports/stock-ledger?fromDay=${today}&toDay=${today}&warehouse=${encodeURIComponent(
      warehouse.code,
    )}&product=${encodeURIComponent(product.id)}&pageSize=50`,
  );
  const recent = page.getByTestId('stock-journal-list');
  // P9 库存层默认进列设置；先断言默认隐藏，再从列设置打开后断言层标签。
  await expect(recent.locator('thead th[data-column-key="inventoryLayerLabel"]')).toHaveCount(0);
  await recent.getByRole('img', { name: 'setting', exact: true }).click();
  const panel = page.locator('.ant-popover:visible').filter({ has: page.getByRole('tree') });
  await panel.getByRole('treeitem').filter({ hasText: '库存层' }).locator('.ant-tree-checkbox').click();
  await page.keyboard.press('Escape');
  await expect(recent.locator('thead th[data-column-key="inventoryLayerLabel"]')).toBeVisible();
  const bucketRow = recent.locator('tbody tr[data-row-key]').filter({ hasText: '按件重登记' }).first();
  await expect(bucketRow.locator('td[data-export-field="inventoryLayerLabel"]')).toHaveText('按件重登记');
  const deltaCell = bucketRow.locator('td[data-export-field="packagesDelta"]');
  await expect(deltaCell.locator(':scope > span > span').nth(0)).toHaveText('2');
  await expect(deltaCell.locator(':scope > span > span').nth(1)).toHaveText(`${tonnes(611000)} 吨`);
  console.log(
    'P3_3B1_WEB_BUCKETS',
    JSON.stringify({ product: product.name, batchNo: batch.batchNo, pieces: 2, grams: 611000 }),
  );
});

test('按件重登记错误/无桶状态：请求失败可重试，空范围显示空态且不出现聚合表', async ({ page }) => {
  test.setTimeout(120000);
  await openApp(page);
  let failing = true;
  await page.route('**/api/v1/stock/buckets?**', (route) =>
    route.fulfill({
      status: failing ? 500 : 200,
      json: {
        code: failing ? 'TEST' : 'OK',
        message: failing ? '桶列表验收失败' : 'ok',
        traceId: 'p3-3b1-buckets',
        data: failing
          ? null
          : {
              items: [],
              total: 0,
              page: 1,
              pageSize: 50,
              summary: { pieces: 0, weightGrams: 0 },
              asOf: '2026-12-02T00:00:00.000Z',
            },
      },
    }),
  );
  await page.goto('/stock?layer=bucket');
  await expect(page.getByText('暂时无法读取', { exact: true })).toBeVisible();
  await expect(page.getByTestId('stock-bucket-table')).toHaveCount(0);
  failing = false;
  await page.getByRole('button', { name: /重\s*试/ }).click();
  await expect(page.getByText('当前范围暂无按件重登记的库存。按件重登记入库并确认入账后，可在这里查看。')).toBeVisible();
  await expect(page.getByTestId('stock-bucket-summary-pieces')).toHaveText('0');
  await expect(page.getByTestId('stock-bucket-summary-tonnes')).toHaveText(tonnes(0));
  // 桶层视图不渲染按包数和吨数登记列表，也不提供出库扣桶。
  await expect(page.getByTestId('stock-list')).toHaveCount(0);
  await expect(page.getByRole('columnheader', { name: '操作' })).toHaveCount(1);
  await expect(page.getByRole('button', { name: '调整件数', exact: true })).toHaveCount(0);
  await expect(page.getByRole('radiogroup', { name: '库存计量方式视图' })).toBeVisible();
  await screenshotWidths(page, 'p3-3b1-stock-buckets-empty');
});
