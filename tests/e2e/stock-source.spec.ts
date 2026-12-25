import { expect, type Page } from '@playwright/test';
import { test } from './list-test';
import { sourceStockSchema, tonnes, webStockQueryListSchema } from '@wms/contracts';

async function openStock(page: Page) {
  await page.goto('/stock/query');
}

async function expectedErpStock(page: Page) {
  const response = await page.request.get('/api/v1/stock/by-source?scope=inventory');
  expect(response.ok()).toBeTruthy();
  const data = sourceStockSchema.parse((await response.json()).data);
  if (data.source !== 'inventory' || !data.subtotal) throw new Error('Expected ERP stock only');
  return data;
}
async function aggregateRowTotal(page: Page) {
  const response = await page.request.get('/api/v1/web/lists/stock?scope=inventory&pageSize=50');
  expect(response.ok()).toBeTruthy();
  return webStockQueryListSchema.parse((await response.json()).data).total;
}

test('用途隔离：库存仅资格商品，无 SPEC 或未归属入口、空表及请求', async ({ page }) => {
  const errors: string[] = [];
  const stockRequests: string[] = [];
  // P19：查询页加载会发起只读显示方案读取（GET /api/v1/stock/display-plan，无 scope）；
  // 单独收集并断言其只读/无库存 scope，其它未授权 stock 端点仍会进入 stockRequests 并被白名单拒绝。
  const displayPlanRequests: { method: string; url: string }[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('request', (request) => {
    const path = new URL(request.url()).pathname;
    if (path === '/api/v1/stock/display-plan') {
      displayPlanRequests.push({ method: request.method(), url: request.url() });
      return;
    }
    if (path === '/api/v1/stock' || path.startsWith('/api/v1/stock/') || path === '/api/v1/web/lists/stock')
      stockRequests.push(request.url());
  });
  await openStock(page);
  const expected = await expectedErpStock(page);
  // P25 §3.7.3：原 stock-source-label 并入统计方式 Tooltip；口径文案仍完整可达，不再重复显示标签。
  await expect(page.getByTestId('stock-source-label')).toHaveCount(0);
  await page.getByTestId('stock-summary-scope').focus();
  await expect(page.locator('.ant-tooltip:not(.ant-tooltip-hidden)').last()).toContainText('统计范围：库存商品');
  await page.getByTestId('stock-summary-scope').blur();
  await expect(page.getByRole('tab')).toHaveCount(0);
  await expect(page.getByTestId('source-stock')).toHaveCount(1);
  await expect(page.getByTestId('source-stock')).toHaveAttribute('data-source', 'inventory');
  // P3-3b1：来源总量 = 聚合 + 实桶；库存页合计也按两层合并展示，分列小计不能直接对比。
  await expect(page.getByTestId('stock-total-packages')).toHaveText(String(expected.subtotal.packages));
  await expect(page.getByTestId('stock-total-tonnes')).toHaveText(tonnes(expected.subtotal.weightGrams));
  // Other suites can populate more than one page. Check the current page against the independent full ERP view.
  const visibleRows = page.getByTestId('stock-list').locator('tbody tr[data-row-key]');
  await expect(visibleRows).toHaveCount(Math.min(await aggregateRowTotal(page), 50));
  for (const tableRow of await visibleRows.all()) {
    const identity = await tableRow.getAttribute('data-row-key');
    // 行身份自 P17 起包含货主（仓库 + 货主 + 商品）；来源视图只按仓库 + 商品比对。
    const parts = JSON.parse(identity ?? '[]') as string[];
    const warehouseCode = parts[0];
    const productCode = parts[parts.length - 1];
    const row = expected.items.find((item) => item.warehouseCode === warehouseCode && item.productCode === productCode);
    expect(row, `Only ERP stock may appear: ${identity}`).toBeDefined();
    if (!row) throw new Error('Visible stock is missing from the ERP-only result');
    await expect(tableRow.getByTestId('stock-row-packages')).toHaveText(String(row.packages));
    await expect(tableRow.getByTestId('stock-row-tonnes')).toHaveText(tonnes(row.weightGrams));
  }
  for (const code of ['ERP-LOOKALIKE', 'SRC-SPEC-A', 'SRC-LOCAL', 'SRC-MISSING']) {
    await expect(page.getByRole('cell', { name: code, exact: true })).toHaveCount(0);
  }
  await expect(page.getByText('未归属', { exact: false })).toHaveCount(0);
  await expect(page.getByText('SPEC 条码目录商品', { exact: false })).toHaveCount(0);
  await expect(page.getByRole('heading', { name: '库存查询', level: 1 })).toBeVisible();
  await expect(page.locator('h2')).toHaveText(['库存概览', '在库明细']);
  await expect(page.locator('.ant-spin-blur')).toHaveCount(0);
  await page.screenshot({ path: '.local/evidence/b6f-1-after-1440.png', fullPage: true });
  await page.setViewportSize({ width: 1280, height: 900 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
  await page.screenshot({ path: '.local/evidence/b6f-1-after-1280.png', fullPage: true });
  expect(stockRequests.length).toBeGreaterThan(0);
  expect(
    stockRequests.every((url) => {
      const request = new URL(url);
      return (
        (request.pathname.startsWith('/api/v1/stock/by-source') || request.pathname === '/api/v1/web/lists/stock') &&
        request.searchParams.get('scope') === 'inventory'
      );
    }),
  ).toBeTruthy();
  expect(displayPlanRequests.length).toBeGreaterThan(0);
  expect(
    displayPlanRequests.every(({ method, url }) => {
      const request = new URL(url);
      return (
        method === 'GET' &&
        request.pathname === '/api/v1/stock/display-plan' &&
        !request.searchParams.has('scope')
      );
    }),
  ).toBeTruthy();
  expect(errors).toEqual([]);
  console.log(
    `ERP_INVENTORY_ONLY ${JSON.stringify({ tabs: 0, source: expected.source, totalRows: expected.items.length, visibleRows: await visibleRows.count(), subtotal: expected.subtotal, nonErpRequests: 0, displayPlanReads: displayPlanRequests.length })}`,
  );
});

test('商品库存加载及错源重试：无资格 响应不显示、不残留数字', async ({ page }) => {
  let release: (() => void) | undefined;
  const waiting = new Promise<void>((resolve) => {
    release = resolve;
  });
  let incorrect = true;
  await page.route('**/api/v1/web/lists/stock?**', async (route) => {
    await waiting;
    const response = await route.fetch();
    const body = await response.json();
    if (incorrect) {
      body.data.source = 'sku-spec';
      body.data.items = body.data.items.map((row: object) => ({ ...row, source: 'sku-spec' }));
    }
    await route.fulfill({ response, json: body });
  });
  await openStock(page);
  const expected = await expectedErpStock(page);
  await expect(page.getByRole('status', { name: '正在查询列表', exact: true })).toBeVisible();
  await expect(page.getByTestId('list-skeleton')).toBeVisible();
  await expect(page.getByTestId('source-stock')).toHaveCount(0);
  release?.();
  await expect(page.getByText('暂时无法读取', { exact: true })).toBeVisible();
  await expect(page.getByTestId('stock-subtotal-packages')).toHaveCount(0);
  incorrect = false;
  await page.getByRole('button', { name: /重\s*试/ }).click();
  await expect(page.getByTestId('stock-total-packages')).toHaveText(String(expected.subtotal.packages));
  await expect(page.getByTestId('source-stock')).toHaveAttribute('data-source', 'inventory');
  console.log('ERP_INVENTORY_RECOVERY wrong_source_display=0; retry=erp-product; tabs=0');
});

test('商品库存空态与无权限：不出现其他用途入口或占位', async ({ page }) => {
  let forbidden = false;
  await page.route('**/api/v1/web/lists/stock?**', (route) =>
    route.fulfill({
      status: forbidden ? 403 : 200,
      json: {
        code: forbidden ? 'FORBIDDEN' : 'OK',
        message: '验收拒绝',
        traceId: 'source-state',
        data: forbidden
          ? null
          : {
              source: 'inventory',
              items: [],
              total: 0,
              page: 1,
              pageSize: 50,
              viewToken: 'empty',
              subtotal: { packages: 0, weightGrams: 0 },
              bucketSubtotal: { packages: 0, weightGrams: 0 },
              summary: {
                onHand: { packages: 0, weightGrams: 0 },
                pending: { packages: 0, weightGrams: 0 },
                available: { packages: 0, weightGrams: 0 },
                productCount: 0,
                gapRows: 0,
                gap: { packages: 0, weightGrams: 0 },
                ownerCount: 0,
                warehouseCount: 0,
              },
              warehouseFacets: [],
              asOf: '2026-11-14T00:00:00.000Z',
              watermark: '0'.repeat(64),
              view: 'rows',
              split: null,
            },
      },
    }),
  );
  await openStock(page);
  await expect(page.getByText('没有符合条件的库存', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: '清空条件' })).toBeVisible();
  await expect(page.getByRole('button', { name: '查看全部库存' })).toBeVisible();
  await expect(page.getByTestId('stock-subtotal-packages')).toHaveText('0');
  await expect(page.getByRole('tab')).toHaveCount(0);
  forbidden = true;
  await page.reload();
  await expect(page.getByText('没有执行此操作的权限', { exact: true })).toBeVisible();
  await expect(page.getByTestId('source-stock')).toHaveCount(0);
  await expect(page.getByRole('tab')).toHaveCount(0);
});
