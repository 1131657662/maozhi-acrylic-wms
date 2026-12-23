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

test('P65 两个隐藏详情路由：计数 45/15/28/7，侧栏无入口，404 结果态可返回', async ({ page }) => {
  const routes = await readFile('apps/web/config/routes.ts', 'utf8');
  const paths = [...routes.matchAll(/path: '([^']+)'/g)].map((match) => match[1]!);
  const hidden = [...routes.matchAll(/hideInMenu: true/g)].length;
  expect(paths).toHaveLength(45);
  expect(hidden).toBe(15);
  expect(paths.length - hidden - 2).toBe(28);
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
  // P20 F-05：搜索图标按钮提供业务中文可访问名（不再只暴露英文 search）。
  const filters = page.getByTestId('warehouse-detail-filters');
  await expect(filters.getByRole('button', { name: '搜索', exact: true })).toBeVisible();
  await expect(filters.getByRole('button', { name: 'search', exact: true })).toHaveCount(0);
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
  // P20 独立审查 02/V09：仓库详情可发列吨主包副（吨在上、包在下）；查询页仍保持包上吨下分列。
  const availableText = await rows.first().getByTestId('stock-available').innerText();
  expect(availableText.indexOf('吨')).toBeGreaterThanOrEqual(0);
  expect(availableText.indexOf('包')).toBeGreaterThan(availableText.indexOf('吨'));
  const table = page.getByTestId('warehouse-detail-table');
  for (const header of ['商品', '货主', '在库', '待发', '可发', '不可归龄', '操作'])
    await expect(table.getByRole('columnheader', { name: header, exact: true })).toBeVisible();
  await expect(page.getByTestId('warehouse-detail-subtotal-label')).toHaveText('当前页合计');
  // P20 V09：详情当前页合计与分层合计统一吨主包副（先吨后包、单位明确、不改数值）。
  await expect(page.getByTestId('warehouse-detail-subtotal')).toContainText(
    `${tonnes(detail.pageSubtotal.weightGrams)} 吨 / ${detail.pageSubtotal.packages} 包`,
  );
  await expect(page.getByTestId('warehouse-detail-subtotal')).not.toContainText(
    `${detail.pageSubtotal.packages} 包 / ${tonnes(detail.pageSubtotal.weightGrams)} 吨`,
  );
  const layerSubtotal = page.getByTestId('warehouse-detail-layer-subtotal');
  await expect(layerSubtotal).toContainText(
    `按包数和吨数登记 ${tonnes(detail.layerSubtotal.aggregate.weightGrams)} 吨 / ${detail.layerSubtotal.aggregate.packages} 包`,
  );
  await expect(layerSubtotal).toContainText(
    `按件重登记 ${tonnes(detail.layerSubtotal.bucket.weightGrams)} 吨 / ${detail.layerSubtotal.bucket.packages} 件`,
  );
  await expect(layerSubtotal).not.toContainText(
    `按包数和吨数登记 ${detail.layerSubtotal.aggregate.packages} 包 / ${tonnes(detail.layerSubtotal.aggregate.weightGrams)} 吨`,
  );
  await expect(layerSubtotal).not.toContainText(
    `按件重登记 ${detail.layerSubtotal.bucket.packages} 件 / ${tonnes(detail.layerSubtotal.bucket.weightGrams)} 吨`,
  );
  await expect(page.getByTestId('warehouse-detail-aging')).toBeVisible();
  await expect(page.getByTestId('warehouse-detail-total')).toContainText('共');
  await expect(page.getByTestId('warehouse-detail-movements')).toBeVisible();
  expect(detail.recentMovements.length).toBeLessThanOrEqual(6);
  if (detail.recentMovements.length > 0) {
    const evidence = page.getByTestId('warehouse-detail-movements').locator('tbody tr[data-row-key] a').first();
    await expect(evidence).toHaveAttribute('href', /^\/reports\/stock-ledger\?/);
    // P20 S10/N05：流水链接统一精确参数 warehouseCodes/productCode/owner。
    await expect(evidence).toHaveAttribute('href', new RegExp(`warehouseCodes=${DEMO_WAREHOUSE}`));
    await expect(evidence).toHaveAttribute('href', /owner=/);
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
  // P20 独立审查 02/V09：商品详情可发列吨主包副。
  const availableText = await warehouseRows.first().getByTestId('stock-available').innerText();
  expect(availableText.indexOf('吨')).toBeGreaterThanOrEqual(0);
  expect(availableText.indexOf('包')).toBeGreaterThan(availableText.indexOf('吨'));
  await expect(page.getByTestId('product-warehouse-subtotal-label')).toHaveText('当前页合计');
  // P20 V09：商品详情当前页合计吨主包副（先吨后包、单位明确），不再保留包/吨旧顺序。
  await expect(page.getByTestId('product-warehouse-subtotal')).toContainText(
    `${tonnes(detail.pageSubtotal.weightGrams)} 吨 / ${detail.pageSubtotal.packages} 包`,
  );
  await expect(page.getByTestId('product-warehouse-subtotal')).not.toContainText(
    `${detail.pageSubtotal.packages} 包 / ${tonnes(detail.pageSubtotal.weightGrams)} 吨`,
  );

  if (detail.bucketCountStatus === 'ok' && (detail.bucketTotal ?? 0) > 0) {
    await expect(page.getByTestId('product-buckets')).toBeVisible();
    await expect(page.getByTestId('product-bucket-more').first()).toBeVisible();
  } else {
    await expect(page.getByTestId('product-buckets-empty')).toContainText('该商品按包数和吨数登记，没有单件重量明细。');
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
    await expect(evidence).toHaveAttribute('href', /productCode=/);
    await expect(evidence).toHaveAttribute('href', /owner=/);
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
    // P20 U-01-07：商品详情行「更多 → 调整库存」需打开 AdjustmentDrawer（不得出现数据异常），Esc 回焦 rowMore。
    const productMore = page.getByTestId('product-warehouse-more').first();
    await productMore.focus();
    await page.keyboard.press('Enter');
    const adjustItem = page.getByRole('menuitem', { name: '调整库存', exact: true });
    await expect(adjustItem).toBeVisible();
    await adjustItem.click();
    const adjustDrawer = page.locator('.ant-drawer-open').filter({ hasText: '库存调整' });
    await expect(adjustDrawer).toBeVisible();
    await expect(page.getByText('数据异常，已记录', { exact: true })).toHaveCount(0);
    await page.keyboard.press('Escape');
    await expect(adjustDrawer).toHaveCount(0);
    await expect(productMore).toBeFocused();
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

test('P65 商品多仓：流水链接仅在显式仓库条件时带 warehouseCodes（精确参数）', async ({ page }) => {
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
  expect(allHref).toContain(`productCode=${row.productCode}`);
  expect(allHref).toMatch(/[?&]owner=[^&]+/);
  expect(allHref).not.toContain('warehouseCodes=');

  await page.goto(`/stock/products/${encodeURIComponent(row.productCode)}?warehouse=${DEMO_WAREHOUSE}`);
  const scopedHref = await page.getByRole('link', { name: /查看全部流水/ }).getAttribute('href');
  expect(scopedHref).toContain(`warehouseCodes=${DEMO_WAREHOUSE}`);
  expect(scopedHref).toContain(`productCode=${row.productCode}`);
  expect(scopedHref).toMatch(/[?&]owner=[^&]+/);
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
  await expect(page.getByTestId('product-buckets-empty')).toContainText('该商品按包数和吨数登记，没有单件重量明细。');
  await expect(page.getByTestId('product-pending-empty')).toContainText('该商品暂无待发');
  await page.unroute(pattern);
});

test('P19 概览：单/两货主自适应不留大片空白，缺口 Tag/入口带 owner/warehouse 下钻', async ({ page }) => {
  const overviewPattern = '**/api/v1/web/stock/overview*';
  const ownerResponse = await page.request.get('/api/v1/web/stock/overview?view=owner');
  const ownerData = ((await ownerResponse.json()) as { data: Record<string, unknown> }).data;
  const owners = ownerData.owners as Array<Record<string, unknown>>;
  const firstOwner = owners[0]!;
  const withGap = {
    ...firstOwner,
    gapProductCount: 2,
    gap: { packages: 1, weightGrams: 100000 },
  };
  const singlePayload = { ...ownerData, owners: [withGap] };
  await page.route(overviewPattern, (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ code: 'OK', message: '', traceId: 'p19-overview', data: singlePayload }),
    }),
  );
  await page.goto('/stock');
  await expect(page.getByTestId('overview-kpi')).toBeVisible();
  const grid = page.getByTestId('overview-owner-grid');
  const card = page.getByTestId('overview-owner-card');
  await expect(card).toHaveCount(1);
  for (const width of [1440, 1280]) {
    await page.setViewportSize({ width, height: 960 });
    await expect
      .poll(async () => {
        const [gridBox, cardBox] = await Promise.all([grid.boundingBox(), card.boundingBox()]);
        return gridBox && cardBox ? cardBox.width / gridBox.width : 0;
      })
      .toBeGreaterThan(0.9);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
  }
  const ownerGapHref = await page.getByTestId('overview-group-gap-link').getAttribute('href');
  expect(ownerGapHref).toContain('planGap=1');
  expect(ownerGapHref).toContain(`owner=${encodeURIComponent(String(firstOwner.ownerCode))}`);
  await page.getByTestId('overview-group-gap').click();
  await expect(page).toHaveURL(/\/stock\/query\?/);
  await expect(page).toHaveURL(/planGap=1/);
  await expect(page).toHaveURL(new RegExp(`owner=${encodeURIComponent(String(firstOwner.ownerCode))}`));
  // 两货主：自适应两列铺满，不留大面积空白。
  const secondOwner = {
    ...firstOwner,
    ownerCode: 'P19-OWNER-2',
    ownerName: 'P19 第二货主',
    gapProductCount: 0,
    gap: { packages: 0, weightGrams: 0 },
  };
  await page.unroute(overviewPattern);
  await page.route(overviewPattern, (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        code: 'OK',
        message: '',
        traceId: 'p19-overview',
        data: { ...ownerData, owners: [withGap, secondOwner] },
      }),
    }),
  );
  await page.goto('/stock');
  await expect(card).toHaveCount(2);
  for (const width of [1440, 1280]) {
    await page.setViewportSize({ width, height: 960 });
    await expect
      .poll(async () => {
        const [gridBox, cardBoxes] = await Promise.all([
          grid.boundingBox(),
          card.evaluateAll((nodes) => nodes.map((node) => node.getBoundingClientRect().width)),
        ]);
        return gridBox && cardBoxes.length === 2
          ? Math.min(...cardBoxes) / gridBox.width
          : 0;
      })
      .toBeGreaterThan(0.4);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
  }
  // 仓库视角缺口 Tag 带 warehouseCodes 下钻。
  const warehouseResponse = await page.request.get('/api/v1/web/stock/overview?view=warehouse');
  const warehouseData = ((await warehouseResponse.json()) as { data: Record<string, unknown> }).data;
  const firstWarehouse = (warehouseData.warehouses as Array<Record<string, unknown>>)[0]!;
  const warehouseWithGap = {
    ...firstWarehouse,
    gapProductCount: 2,
    gap: { packages: 1, weightGrams: 100000 },
  };
  await page.unroute(overviewPattern);
  await page.route(overviewPattern, (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        code: 'OK',
        message: '',
        traceId: 'p19-overview',
        data: { ...warehouseData, warehouses: [warehouseWithGap] },
      }),
    }),
  );
  await page.goto('/stock?view=warehouse');
  await expect(page.getByTestId('overview-warehouse-card')).toHaveCount(1);
  const warehouseGapHref = await page.getByTestId('overview-group-gap-link').getAttribute('href');
  expect(warehouseGapHref).toContain('planGap=1');
  expect(warehouseGapHref).toContain(
    `warehouseCodes=${encodeURIComponent(String(firstWarehouse.warehouseCode))}`,
  );
  await page.unroute(overviewPattern);
});

test('P19 详情 KPI 主副单位统一（吨为主、包为副），商品详情范围文案准确', async ({ page }) => {
  const warehouseResponse = await page.request.get(
    `/api/v1/web/stock/warehouses/${DEMO_WAREHOUSE}?page=1&pageSize=20`,
  );
  const warehouseDetail = stockWarehouseDetailSchema.parse((await warehouseResponse.json()).data);
  await page.goto(`/stock/warehouses/${DEMO_WAREHOUSE}`);
  await expect(page.getByTestId('warehouse-kpi-onhand-value')).toHaveText(
    `${tonnes(warehouseDetail.totals.onHand.weightGrams)} 吨`,
  );
  const pendingEmpty =
    warehouseDetail.totals.pending.packages === 0 && warehouseDetail.totals.pending.weightGrams === 0;
  await expect(page.getByTestId('warehouse-kpi-pending-value')).toHaveText(
    pendingEmpty ? '无待发' : `${tonnes(warehouseDetail.totals.pending.weightGrams)} 吨`,
  );
  if (!pendingEmpty)
    await expect(page.getByTestId('warehouse-kpi-pending-sub')).toHaveText(
      `${warehouseDetail.totals.pending.packages} 包`,
    );
  const warehouseGap =
    warehouseDetail.totals.available.packages < 0 || warehouseDetail.totals.available.weightGrams < 0;
  await expect(page.getByTestId('warehouse-kpi-available-value')).toHaveText(
    `${warehouseGap ? '计划缺口 ' : ''}${tonnes(warehouseDetail.totals.available.weightGrams)} 吨`,
  );
  await expect(page.getByTestId('warehouse-kpi-available-sub')).toBeVisible();
  await expect(page.getByTestId('warehouse-kpi-available-sub')).toContainText(
    `${warehouseDetail.totals.available.packages} 包`,
  );
  await expect(page.getByTestId('warehouse-kpi-available-sub')).toContainText('可发 = 在库 − 待发');

  const listResponse = await page.request.get('/api/v1/web/lists/stock?scope=inventory&page=1&pageSize=20');
  const row = webStockQueryListSchema.parse((await listResponse.json()).data).items[0]!;
  const path = `/api/v1/web/stock/products/${row.productCode}`;
  const pattern = `**${path}**`;
  const real = (await (await page.request.get(path)).json()) as { data: Record<string, unknown> };
  const body = { ...real, data: structuredClone(real.data) };
  const totals = body.data.totals as Record<string, unknown>;
  totals.pending = { packages: 2, weightGrams: 600000 };
  totals.available = { packages: 3, weightGrams: 763200 };
  await page.route(pattern, (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) }),
  );
  await page.goto(`/stock/products/${encodeURIComponent(row.productCode)}`);
  await expect(page.getByTestId('product-kpi-onhand-value')).toHaveText(/吨$/);
  await expect(page.getByTestId('product-kpi-pending-value')).toHaveText('0.6000 吨');
  await expect(page.getByTestId('product-kpi-pending-sub')).toHaveText('2 包');
  await expect(page.getByTestId('product-kpi-available-value')).toHaveText('0.7632 吨');
  await expect(page.getByTestId('product-kpi-available-sub')).toContainText('3 包');
  await expect(page.getByTestId('product-kpi-available-sub')).toContainText('可发 = 在库 − 待发');
  // 计划缺口同时说明包吨（主单位仍为吨）。
  totals.available = { packages: -1, weightGrams: -49100 };
  await page.unroute(pattern);
  await page.route(pattern, (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) }),
  );
  await page.reload();
  await expect(page.getByTestId('product-kpi-available-value')).toHaveText('计划缺口 -0.0491 吨');
  await expect(page.getByTestId('product-kpi-available-sub')).toContainText('-1 包');
  await expect(page.getByTestId('product-kpi-available-sub')).toContainText('可发 = 在库 − 待发');
  await page.unroute(pattern);

  // 商品详情按仓+货主筛选：范围标题精确等于 API 名称文案（不追加内部编码），说明 KPI 与列表同范围。
  const detail = stockProductDetailSchema.parse(body.data);
  const scopedWarehouse = detail.warehouses[0];
  const scopedWarehouseCode = scopedWarehouse?.warehouseCode ?? row.warehouseCode;
  await page.goto(
    `/stock/products/${encodeURIComponent(row.productCode)}?warehouse=${encodeURIComponent(scopedWarehouseCode)}&owner=${encodeURIComponent(detail.product.ownerCode)}`,
  );
  await expect(page.getByTestId('product-detail-scope')).toContainText(
    scopedWarehouse ? `仓库：${scopedWarehouse.warehouseName}` : '仓库：所选仓库',
  );
  await expect(page.getByTestId('product-detail-scope')).toContainText('货主 1 个');
  await expect(page.getByTestId('product-detail-scope')).toContainText('KPI 与列表均按此范围统计');
  await expect(page.getByTestId('product-detail-scope').locator('.ant-alert-title')).toHaveText(
    `当前只看：${scopedWarehouse ? `仓库：${scopedWarehouse.warehouseName}` : '仓库：所选仓库'} · 货主 1 个（KPI 与列表均按此范围统计）`,
  );
});

test('P19 详情双击互链携带 listReturn；1280 可发不被固定操作列遮挡、型号完整可读', async ({ page }) => {
  const detailResponse = await page.request.get(
    `/api/v1/web/stock/warehouses/${DEMO_WAREHOUSE}?page=1&pageSize=20`,
  );
  const detail = stockWarehouseDetailSchema.parse((await detailResponse.json()).data);
  const warehouseUrl = `/stock/warehouses/${DEMO_WAREHOUSE}?page=1&pageSize=20`;
  await page.goto(warehouseUrl);
  const rows = page.getByTestId('warehouse-detail-table').locator('tbody tr[data-row-key]');
  await expect(rows.first()).toBeVisible();
  if (detail.items.length > 0) {
    const firstRow = rows.first();
    await expect(firstRow).toContainText(detail.items[0]!.productModel ?? '—');
    // 双击商品行进入商品详情，返回时恢复来源 URL（页码/筛选）。
    await firstRow.locator('td').nth(1).dblclick();
    await expect(page).toHaveURL(/\/stock\/products\/.+\?warehouse=/);
    const productUrl = page.url();
    await page.getByTestId('stock-detail-back').click();
    await expect(page).toHaveURL(new RegExp(`${warehouseUrl.replace('?', '\\?')}$`));
    // 1280：可发列不与固定操作列重叠，页面零横滚。
    await page.setViewportSize({ width: 1280, height: 960 });
    const row = rows.first();
    const available = row.getByTestId('stock-available');
    const actionCell = row.locator('td').last();
    await expect
      .poll(async () => {
        const [availableBox, actionBox] = await Promise.all([
          available.boundingBox(),
          actionCell.boundingBox(),
        ]);
        return availableBox && actionBox ? actionBox.x - (availableBox.x + availableBox.width) : -1;
      })
      .toBeGreaterThanOrEqual(-1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
    // 进入商品详情后再次双击仓库行，返回应恢复商品详情来源 URL。
    await page.setViewportSize({ width: 1440, height: 960 });
    await page.goto(productUrl);
    const productRows = page.getByTestId('product-warehouse-table').locator('tbody tr[data-row-key]');
    await expect(productRows.first()).toBeVisible();
    await productRows.first().locator('td').nth(1).dblclick();
    await expect(page).toHaveURL(/\/stock\/warehouses\/.+\?product=/);
    await page.getByTestId('stock-detail-back').click();
    await expect(page).toHaveURL(new RegExp(`${productUrl.replace('?', '\\?')}$`));
  }
});
