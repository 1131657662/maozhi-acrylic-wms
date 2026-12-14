import { readFile } from 'node:fs/promises';
import { expect } from '@playwright/test';
import {
  stockProductDetailSchema,
  stockWarehouseDetailSchema,
  tonnes,
  webStockQueryListSchema,
} from '@wms/contracts';
import { test } from './list-test';

const DEMO_WAREHOUSE = 'DEMO-WH';

test('P65 两个隐藏详情路由：计数 40/15/23/7，侧栏无入口，404 结果态可返回', async ({ page }) => {
  const routes = await readFile('apps/web/config/routes.ts', 'utf8');
  const paths = [...routes.matchAll(/path: '([^']+)'/g)].map((match) => match[1]!);
  const hidden = [...routes.matchAll(/hideInMenu: true/g)].length;
  expect(paths).toHaveLength(40);
  expect(hidden).toBe(15);
  expect(paths.length - hidden - 2).toBe(23);
  for (const path of ['/stock/warehouses/:code', '/stock/products/:code']) expect(paths).toContain(path);

  await page.goto('/stock/query');
  // P12-6：默认只展开当前路由所在组，库存组 6 项可见；其余组收起不挂载选项链接。
  await expect(page.locator('aside.ant-layout-sider .ant-menu a:visible')).toHaveCount(6);
  await expect(page.locator('aside.ant-layout-sider a[href^="/stock/warehouses"]')).toHaveCount(0);
  await expect(page.locator('aside.ant-layout-sider a[href^="/stock/products"]')).toHaveCount(0);

  await page.goto('/stock/warehouses/NO-SUCH-WAREHOUSE');
  await expect(page.getByText('仓库不存在', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: '返回库存查询' })).toBeVisible();

  await page.goto('/stock/products/NO-SUCH-PRODUCT');
  await expect(page.getByText('商品不存在', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: '返回库存查询' })).toBeVisible();
});

test('P65 详情返回来源：详情互链与查询+hash 保留，无 state 才回库存查询', async ({ page }) => {
  await page.goto(`/stock/warehouses/${DEMO_WAREHOUSE}`);
  const productLink = page.getByTestId('warehouse-detail-table').locator('tbody tr[data-row-key] a').first();
  await expect(productLink).toBeVisible();
  await productLink.click();
  await expect(page).toHaveURL(/\/stock\/products\/.+\?warehouse=/);
  await page.getByTestId('stock-detail-back').click();
  await expect(page).toHaveURL(new RegExp(`/stock/warehouses/${DEMO_WAREHOUSE}$`));

  await page.goto(`/stock/query?warehouseCodes=${DEMO_WAREHOUSE}&pageSize=20#stock-query`);
  const warehouseLink = page.getByTestId('stock-warehouse-detail-link');
  await expect(warehouseLink).toBeVisible();
  await warehouseLink.click();
  await expect(page).toHaveURL(new RegExp(`/stock/warehouses/${DEMO_WAREHOUSE}`));
  await page.getByTestId('stock-detail-back').click();
  await expect(page).toHaveURL(`/stock/query?warehouseCodes=${DEMO_WAREHOUSE}&pageSize=20#stock-query`);

  await page.goto(`/stock/warehouses/${DEMO_WAREHOUSE}`);
  await page.getByTestId('stock-detail-back').click();
  await expect(page).toHaveURL('/stock/query');
});

test('P65 仓库库存详情：KPI 来自全仓汇总、商品表 7 列、当前页合计、库龄与最近 6 变动', async ({ page }) => {
  const response = page.waitForResponse((res) => new URL(res.url()).pathname === `/api/v1/web/stock/warehouses/${DEMO_WAREHOUSE}`);
  await page.goto(`/stock/warehouses/${DEMO_WAREHOUSE}`);
  const detail = stockWarehouseDetailSchema.parse((await (await response).json()).data);

  await expect(page.getByRole('heading', { name: detail.warehouse.name })).toBeVisible();
  await expect(page.getByTestId('warehouse-detail-breadcrumb')).toContainText('库存查询');
  await expect(page.getByTestId('warehouse-detail-kpi-scope')).toContainText('全仓汇总');
  await expect(page.getByTestId('warehouse-detail-owner-scope')).toContainText(`当前范围 ${detail.totals.ownerCount} 个货主`);
  await expect(page.getByTestId('warehouse-detail-return')).toBeVisible();
  await expect(page.getByTestId('warehouse-kpi-onhand-value')).toHaveText(
    `${tonnes(detail.totals.onHand.weightGrams)} 吨`,
  );
  const pendingText =
    detail.totals.pending.packages === 0 && detail.totals.pending.weightGrams === 0
      ? '无待发'
      : `${tonnes(detail.totals.pending.weightGrams)} 吨`;
  await expect(page.getByTestId('warehouse-kpi-pending-value')).toHaveText(pendingText);
  await expect(page.getByTestId('warehouse-kpi-available-value')).toBeVisible();
  await expect(page.getByTestId('warehouse-kpi-unaging-value')).toHaveText(
    `${tonnes(detail.totals.aging.unagingGrams)} 吨`,
  );

  const rows = page.getByTestId('warehouse-detail-table').locator('tbody tr[data-row-key]');
  await expect(rows).toHaveCount(detail.items.length);
  const table = page.getByTestId('warehouse-detail-table');
  for (const header of ['商品', '货主', '在库', '待发', '可发', '不可归龄', '操作'])
    await expect(table.getByRole('columnheader', { name: header, exact: true })).toBeVisible();
  await expect(page.getByTestId('warehouse-detail-subtotal-label')).toHaveText('当前页合计');
  await expect(page.getByTestId('warehouse-detail-subtotal')).toContainText(
    `${detail.pageSubtotal.packages} 包 / ${tonnes(detail.pageSubtotal.weightGrams)} 吨`,
  );
  await expect(page.getByTestId('warehouse-detail-aging')).toBeVisible();
  await expect(page.getByTestId('warehouse-detail-total')).toContainText('共');
  await expect(page.getByTestId('warehouse-detail-movements')).toBeVisible();
  expect(detail.recentMovements.length).toBeLessThanOrEqual(6);
  if (detail.recentMovements.length > 0) {
    const evidence = page.getByTestId('warehouse-detail-movements').locator('tbody tr[data-row-key] a').first();
    await expect(evidence).toHaveAttribute('href', /^\/reports\/stock-ledger\?/);
    await expect(evidence).toHaveAttribute('href', /warehouse=/);
    await expect(page.locator('a[href^="/stock/journal"]')).toHaveCount(0);
  }
  const icon = page.getByTestId('stock-detail-title-icon');
  await expect(icon).toBeVisible();
  expect(Math.round((await icon.boundingBox())!.width)).toBe(16);

  const unaging = page.getByTestId('detail-aging-unaging').first();
  if (await unaging.count()) {
    await unaging.hover();
    await expect(page.getByTestId('detail-aging-tooltip-reason')).toContainText('不可归龄');
  }

  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: '导出当前页' }).click();
  const download = await downloadPromise;
  const csv = await readFile((await download.path())!, 'utf8');
  const lines = csv.replace(/^\uFEFF/, '').trim().split(/\r?\n/);
  expect(lines[0]).toContain('库龄');
  expect(lines).toHaveLength(detail.items.length + 1);

  if (detail.items.length > 0) {
    await expect(page.getByTestId('warehouse-row-more').first()).toBeVisible();
    const productHref = new URL(
      (await page.getByTestId('warehouse-detail-table').locator('tbody tr[data-row-key] a').first().getAttribute('href'))!,
      'http://127.0.0.1',
    );
    expect(productHref.pathname).toMatch(/^\/stock\/products\/.+/);
    expect(productHref.searchParams.get('warehouse')).toBe(DEMO_WAREHOUSE);
  }

  for (const width of [1440, 1280]) {
    await page.setViewportSize({ width, height: 960 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
    await page.screenshot({
      path: `.local/evidence/p6-5-stock-details/warehouse-${width}.png`,
      fullPage: true,
      animations: 'disabled',
    });
  }
  if (detail.items.length > 0) {
    const firstCell = rows.first().locator('td').first();
    await expect(firstCell).toContainText(detail.items[0]!.productName);
    await expect(firstCell).toContainText(detail.items[0]!.productModel ?? '—');
  }
});

test('P65 商品库存详情：KPI、仓库分布、件重桶/待发条件区、最近 6 流水与互链', async ({ page }) => {
  const listResponse = await page.request.get('/api/v1/web/lists/stock?scope=inventory&page=1&pageSize=20');
  const list = webStockQueryListSchema.parse((await listResponse.json()).data);
  const row = list.items[0]!;
  const response = page.waitForResponse(
    (res) => new URL(res.url()).pathname === `/api/v1/web/stock/products/${row.productCode}`,
  );
  await page.goto(`/stock/products/${encodeURIComponent(row.productCode)}?warehouse=${encodeURIComponent(row.warehouseCode)}`);
  const detail = stockProductDetailSchema.parse((await (await response).json()).data);

  await expect(page.getByRole('heading', { name: detail.product.name })).toBeVisible();
  await expect(page.getByTestId('product-detail-breadcrumb')).toContainText('库存查询');
  await expect(page.getByTestId('product-detail-kpi-scope')).toContainText('全部仓库汇总');
  await expect(page.getByTestId('product-detail-code')).toContainText('编码');
  await expect(page.getByTestId('product-detail-return')).toBeVisible();
  await expect(page.getByTestId('product-kpi-onhand-value')).toHaveText(
    `${tonnes(detail.totals.onHand.weightGrams)} 吨`,
  );
  await expect(page.getByTestId('product-kpi-available-value')).toBeVisible();
  await expect(page.getByTestId('product-kpi-aging')).toBeVisible();

  const warehouseRows = page.getByTestId('product-warehouse-table').locator('tbody tr[data-row-key]');
  await expect(warehouseRows).toHaveCount(detail.warehouses.length);
  await expect(page.getByTestId('product-warehouse-subtotal-label')).toHaveText('当前页合计');

  if (detail.bucketCountStatus === 'ok' && (detail.bucketTotal ?? 0) > 0) {
    await expect(page.getByTestId('product-buckets')).toBeVisible();
    await expect(page.getByTestId('product-bucket-more').first()).toBeVisible();
  } else {
    await expect(page.getByTestId('product-buckets-empty')).toContainText('无件重桶明细');
  }
  if (detail.pendingCountStatus === 'ok' && (detail.pendingTotal ?? 0) > 0)
    await expect(page.getByTestId('product-pending')).toBeVisible();
  else await expect(page.getByTestId('product-pending-empty')).toContainText('该商品暂无待发');
  await expect(page.getByTestId('product-detail-aging')).toBeVisible();
  if (detail.totals.gapWarehouseCount > 0)
    await expect(page.getByTestId('product-detail-gap')).toContainText('待发超过在库');
  await expect(page.getByTestId('product-detail-movements')).toBeVisible();
  expect(detail.recentMovements.length).toBeLessThanOrEqual(6);
  if (detail.recentMovements.length > 0) {
    const evidence = page.getByTestId('product-detail-movements').locator('tbody tr[data-row-key] a').first();
    await expect(evidence).toHaveAttribute('href', /^\/reports\/stock-ledger\?/);
    await expect(evidence).toHaveAttribute('href', /product=/);
    await expect(page.locator('a[href^="/stock/journal"]')).toHaveCount(0);
  }

  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: '导出当前页' }).click();
  const download = await downloadPromise;
  const csv = await readFile((await download.path())!, 'utf8');
  const lines = csv.replace(/^\uFEFF/, '').trim().split(/\r?\n/);
  expect(lines[0]).toContain('库龄');
  expect(lines).toHaveLength(detail.warehouses.length + 1);

  for (const width of [1440, 1280]) {
    await page.setViewportSize({ width, height: 960 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
    await page.screenshot({
      path: `.local/evidence/p6-5-stock-details/product-${width}.png`,
      fullPage: true,
      animations: 'disabled',
    });
  }

  if (detail.warehouses.length > 0) {
    await expect(page.getByTestId('product-warehouse-more').first()).toBeVisible();
    const warehouseLink = page.getByTestId('product-warehouse-table').locator('tbody tr[data-row-key] a').first();
    await warehouseLink.click();
    await expect(page).toHaveURL(/\/stock\/warehouses\/.+\?product=/);
  }
});

test('P17 仓库分页由详情 counts 驱动（>40 行），不用当前页长度推算', async ({ page, request }) => {
  const detailPath = `/api/v1/web/stock/warehouses/${DEMO_WAREHOUSE}`;
  const pattern = `**${detailPath}**`;
  const real = (await (await request.get(`${detailPath}?page=1&pageSize=20`)).json()) as {
    data: unknown;
  };
  await page.route(pattern, (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ ...real, data: { ...(real.data as object), counts: { status: 'ok', total: 45, retryable: false } } }),
    }),
  );
  const first = page.waitForResponse(
    (res) => new URL(res.url()).pathname === detailPath && new URL(res.url()).searchParams.get('page') === '1',
  );
  await page.goto(`/stock/warehouses/${DEMO_WAREHOUSE}?page=1&pageSize=20`);
  await first;
  await expect(page.getByText('共 45 行')).toBeVisible();
  await expect(page.locator('.ant-pagination-item-3')).toBeVisible();
  await page.locator('.ant-pagination-item-2').click();
  await expect(page).toHaveURL(/page=2/);
  await page.unroute(pattern);
});

test('P17 仓库行数计数失败：显示总数暂不可用+重试，保留本页且不猜总数', async ({ page, request }) => {
  const detailPath = `/api/v1/web/stock/warehouses/${DEMO_WAREHOUSE}`;
  const pattern = `**${detailPath}**`;
  let unavailable = true;
  const real = (await (await request.get(`${detailPath}?page=1&pageSize=20`)).json()) as { data: { counts: unknown } };
  await page.route(pattern, (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        ...real,
        data: {
          ...real.data,
          counts: unavailable
            ? { status: 'unavailable', total: null, retryable: true }
            : real.data.counts,
        },
      }),
    }),
  );
  const first = page.waitForResponse((res) => new URL(res.url()).pathname === detailPath);
  await page.goto(`/stock/warehouses/${DEMO_WAREHOUSE}?page=1&pageSize=20`);
  const detail = stockWarehouseDetailSchema.parse((await (await first).json()).data);
  const rows = page.getByTestId('warehouse-detail-table').locator('tbody tr[data-row-key]');
  await expect(rows).toHaveCount(detail.items.length);
  await expect(page.getByTestId('warehouse-detail-total')).toHaveText('总数暂不可用');
  await expect(page.getByTestId('warehouse-detail-count-retry')).toBeVisible();
  await expect(page.locator('.ant-pagination-item-3')).toHaveCount(0);
  // 重试后恢复服务端行数，仍保留本页数据。
  unavailable = false;
  await page.getByTestId('warehouse-detail-count-retry').click();
  await expect(page.getByTestId('warehouse-detail-total')).toContainText('共');
  await expect(rows).toHaveCount(detail.items.length);
  await page.unroute(pattern);
});

test('P65 商品多仓：流水链接仅在显式仓库条件时带 warehouse', async ({ page }) => {
  const listResponse = await page.request.get('/api/v1/web/lists/stock?scope=inventory&page=1&pageSize=20');
  const row = webStockQueryListSchema.parse((await listResponse.json()).data).items[0]!;
  const path = `/api/v1/web/stock/products/${row.productCode}`;
  const pattern = `**${path}**`;
  await page.route(pattern, async (route) => {
    const response = await route.fetch();
    const body = await response.json();
    const first = body.data.warehouses[0];
    if (first) {
      body.data.warehouses = [
        first,
        { ...first, warehouseCode: 'DEMO-WH-2', warehouseName: '合成二仓', active: true },
      ];
      body.data.totals.warehouseCount = 2;
    }
    await route.fulfill({ response, json: body });
  });
  await page.goto(`/stock/products/${encodeURIComponent(row.productCode)}`);
  await expect(page.getByTestId('product-warehouse-table').locator('tbody tr[data-row-key]')).toHaveCount(2);
  const allHref = await page.getByRole('link', { name: /查看全部流水/ }).getAttribute('href');
  expect(allHref).toContain(`product=${row.productCode}`);
  expect(allHref).not.toContain('warehouse=');

  await page.goto(`/stock/products/${encodeURIComponent(row.productCode)}?warehouse=${DEMO_WAREHOUSE}`);
  const scopedHref = await page.getByRole('link', { name: /查看全部流水/ }).getAttribute('href');
  expect(scopedHref).toContain(`warehouse=${DEMO_WAREHOUSE}`);
  await page.unroute(pattern);
});

test('P17 商品详情：分仓缺口/实桶截断/待发与库龄不可用分开显示', async ({ page, request }) => {
  const listResponse = await page.request.get('/api/v1/web/lists/stock?scope=inventory&page=1&pageSize=20');
  const row = webStockQueryListSchema.parse((await listResponse.json()).data).items[0]!;
  const path = `/api/v1/web/stock/products/${row.productCode}`;
  const pattern = `**${path}**`;
  let phase: 'counts' | 'evidence' = 'counts';
  const real = (await (await request.get(path)).json()) as { data: Record<string, unknown> };
  await page.route(pattern, async (route) => {
    const body = { ...real, data: structuredClone(real.data) };
    const data = body.data;
    const warehouses = data.warehouses as Array<{
      warehouseCode: string;
      warehouseName: string;
      hasGap: boolean;
      gap: { packages: number; weightGrams: number };
    }>;
    const warehouse = warehouses[0];
    const product = data.product as { ownerCode: string; ownerName: string };
    const totals = data.totals as Record<string, unknown>;
    totals.onHand = { packages: 4, weightGrams: 1063200 };
    totals.pending = { packages: 1, weightGrams: 300000 };
    totals.available = { packages: 3, weightGrams: 763200 };
    totals.aging = { buckets: [1000, 249900, 0, 0, 0], unagingGrams: 812300 };
    totals.gapWarehouseCount = 1;
    totals.gap = { packages: 1, weightGrams: 49100 };
    if (warehouse) {
      warehouse.hasGap = true;
      warehouse.gap = { packages: 1, weightGrams: 49100 };
    }
    data.buckets = warehouse
      ? [
          {
            warehouseCode: warehouse.warehouseCode,
            warehouseName: warehouse.warehouseName,
            ownerCode: product.ownerCode,
            ownerName: product.ownerName,
            batchNo: 'B-250',
            grade: '优等品',
            pieceWeightGrams: 305000,
            pieces: 2,
            weightGrams: 610000,
          },
        ]
      : [];
    if (phase === 'counts') {
      data.bucketTotal = 250;
      data.bucketCountStatus = 'ok';
      data.bucketTruncated = true;
      data.pendingTotal = null;
      data.pendingCountStatus = 'unavailable';
      data.pendingOutbound = [];
      totals.aging = { buckets: [0, 0, 0, 0, 0], unagingGrams: 1063200 };
    } else {
      data.bucketTotal = null;
      data.bucketCountStatus = 'unavailable';
      data.bucketTruncated = false;
      data.pendingTotal = 3;
      data.pendingCountStatus = 'ok';
      data.pendingOutbound = [];
      totals.aging = { buckets: [1000, 249900, 0, 0, 0], unagingGrams: 812300 };
    }
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
  });
  await page.goto(`/stock/products/${encodeURIComponent(row.productCode)}`);
  await expect(page.getByTestId('product-detail-gap')).toContainText('待发超过在库');
  await expect(page.getByTestId('product-warehouse-gap').first()).toBeVisible();
  await expect(page.getByTestId('product-buckets-truncated')).toContainText('共 250 条');
  await expect(page.getByTestId('product-buckets')).toContainText('305.0 kg');
  await expect(page.getByTestId('product-pending-count-unavailable')).toBeVisible();
  await expect(page.getByTestId('product-pending-retry')).toBeVisible();
  await expect(page.getByTestId('product-detail-aging-unavailable')).toBeVisible();
  await expect(page.getByTestId('product-detail-aging-unavailable')).toHaveText('—');

  phase = 'evidence';
  await page.reload();
  await expect(page.getByTestId('product-buckets-count-unavailable')).toBeVisible();
  await expect(page.getByTestId('product-pending-evidence-missing')).toContainText('未提供逐单依据');
  await expect(page.getByTestId('product-pending-empty')).toHaveCount(0);
  await page.unroute(pattern);
});

test('P65 仓库详情加载/失败/空态：页头保留、重试可用、不用空表冒充 0 库存', async ({ page }) => {
  const pattern = '**/api/v1/web/stock/warehouses/DEMO-WH**';
  await page.route(pattern, async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 700));
    await route.continue();
  });
  const loading = page.goto(`/stock/warehouses/${DEMO_WAREHOUSE}`);
  await expect(page.getByTestId('warehouse-detail-loading')).toBeVisible();
  await loading;
  await expect(page.getByTestId('warehouse-detail')).toBeVisible();
  await page.unroute(pattern);

  await page.route(pattern, (route) =>
    route.fulfill({
      status: 500,
      contentType: 'application/json',
      body: JSON.stringify({ code: 'TEST_ERROR', message: '读取失败', traceId: 'p65', data: null }),
    }),
  );
  await page.goto(`/stock/warehouses/${DEMO_WAREHOUSE}`);
  await expect(page.getByRole('heading', { name: '仓库库存详情' })).toBeVisible();
  await expect(page.getByRole('button', { name: '重试' })).toBeVisible();
  await page.unroute(pattern);

  await page.route(pattern, async (route) => {
    const response = await route.fetch();
    const body = await response.json();
    const data = body.data;
    body.data = {
      ...data,
      totals: {
        ...data.totals,
        onHand: { packages: 0, weightGrams: 0 },
        pending: { packages: 0, weightGrams: 0 },
        available: { packages: 0, weightGrams: 0 },
        productCount: 0,
        ownerCount: 0,
        aging: { buckets: [0, 0, 0, 0, 0], unagingGrams: 0 },
      },
      items: [],
      pageSubtotal: { packages: 0, weightGrams: 0 },
      layerSubtotal: {
        aggregate: { packages: 0, weightGrams: 0 },
        bucket: { packages: 0, weightGrams: 0 },
      },
      recentMovements: [],
    };
    await route.fulfill({ response, json: body });
  });
  await page.goto(`/stock/warehouses/${DEMO_WAREHOUSE}`);
  await expect(page.getByText('该仓库暂无库存', { exact: true })).toBeVisible();
  await page.unroute(pattern);
});

test('P65 商品详情加载/失败/空态：无库存仍有说明与流水空态', async ({ page }) => {
  const listResponse = await page.request.get('/api/v1/web/lists/stock?scope=inventory&page=1&pageSize=20');
  const row = webStockQueryListSchema.parse((await listResponse.json()).data).items[0]!;
  const path = `/api/v1/web/stock/products/${row.productCode}`;
  const pattern = `**${path}**`;
  await page.route(pattern, async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 700));
    await route.continue();
  });
  const loading = page.goto(`/stock/products/${encodeURIComponent(row.productCode)}`);
  await expect(page.getByTestId('product-detail-loading')).toBeVisible();
  await loading;
  await expect(page.getByTestId('product-detail')).toBeVisible();
  await page.unroute(pattern);

  await page.route(pattern, (route) =>
    route.fulfill({
      status: 500,
      contentType: 'application/json',
      body: JSON.stringify({ code: 'TEST_ERROR', message: '读取失败', traceId: 'p65', data: null }),
    }),
  );
  await page.goto(`/stock/products/${encodeURIComponent(row.productCode)}`);
  await expect(page.getByRole('heading', { name: '商品库存详情' })).toBeVisible();
  await expect(page.getByRole('button', { name: '重试' })).toBeVisible();
  await page.unroute(pattern);

  await page.route(pattern, async (route) => {
    const response = await route.fetch();
    const body = await response.json();
    const data = body.data;
    body.data = {
      ...data,
      totals: {
        ...data.totals,
        onHand: { packages: 0, weightGrams: 0 },
        pending: { packages: 0, weightGrams: 0 },
        available: { packages: 0, weightGrams: 0 },
        warehouseCount: 0,
        aging: { buckets: [0, 0, 0, 0, 0], unagingGrams: 0 },
      },
      warehouses: [],
      buckets: [],
      bucketTotal: 0,
      bucketTruncated: false,
      pendingOutbound: [],
      pendingTotal: 0,
      pendingTruncated: false,
      pageSubtotal: { packages: 0, weightGrams: 0 },
      recentMovements: [],
    };
    await route.fulfill({ response, json: body });
  });
  await page.goto(`/stock/products/${encodeURIComponent(row.productCode)}`);
  await expect(page.getByText('当前无库存，以下保留最近流水', { exact: true })).toBeVisible();
  await expect(page.getByTestId('product-buckets-empty')).toContainText('无件重桶明细');
  await expect(page.getByTestId('product-pending-empty')).toContainText('该商品暂无待发');
  await page.unroute(pattern);
});
