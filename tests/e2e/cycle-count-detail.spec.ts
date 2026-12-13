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

async function openReading(page: Page, row: ReturnType<Page['locator']>, title: string) {
  await row.getByRole('button', { name: '录入', exact: true }).click();
  return page.locator('.ant-drawer').filter({ hasText: title });
}

async function saveReading(page: Page, drawer: ReturnType<Page['locator']>, values: Record<string, string>) {
  for (const [label, value] of Object.entries(values)) {
    await drawer.getByLabel(label, { exact: true }).fill(value);
  }
  await drawer.getByRole('button', { name: '保存实盘', exact: true }).click();
  await expect(drawer).toHaveCount(0);
}

async function aggregateSeed() {
  const db = e2eDatabase();
  try {
    const suffix = randomUUID().slice(0, 8);
    const warehouseCode = `CC-${suffix}`;
    const warehouseName = `循环盘点仓-${suffix}`;
    const owner = String((await db.get('SELECT code FROM master_owners WHERE is_default=1'))?.code);
    await db.run(
      'INSERT INTO master_warehouses(code,name,created_at,updated_at) VALUES(?,?,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3))',
      [warehouseCode, warehouseName],
    );
    const addProduct = async (key: string, packages: number | null, tonnes: number) => {
      const code = `CC-${key}-${suffix}`;
      const name = `循环盘点${key}商品-${suffix}`;
      await db.run(
        `INSERT INTO master_products(code,id,owner_code,name,active,created_at,updated_at,source_kind,source_del_flag,inventory_eligible)
         VALUES(?,?,?,?,1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3),'erp-product',0,1)`,
        [code, randomUUID(), owner, name],
      );
      if (packages !== null)
        await insertStockCell(db, {
          warehouseCode,
          ownerCode: owner,
          productCode: code,
          packages,
          tonnes,
          roughArea: 'A区',
        });
      return { code, name };
    };
    const stock = await addProduct('盘亏', 6, 1.8);
    const zeroBook = await addProduct('盘盈', null, 0);
    const unchanged = await addProduct('无差异', 3, 0.9);
    return { warehouseCode, warehouseName, owner, stock, zeroBook, unchanged };
  } finally {
    await db.close();
  }
}

test('循环盘点详情（聚合层）：4 KPI、三态信息条、零账面盘盈、唯一回写与只写差异', async ({ page }) => {
  test.setTimeout(240000);
  await openApp(page);
  const seed = await aggregateSeed();
  const created = await post(page, '/cycle-counts', {
    warehouseCode: seed.warehouseCode,
    inventoryLayer: 'aggregate',
    cycleType: 'monthly',
    scopeKind: 'products',
    productCodes: [seed.stock.code, seed.zeroBook.code, seed.unchanged.code],
  });
  expect(created.status()).toBe(200);
  const count = (await created.json()).data as { id: string; number: string };
  await page.goto(`/cycle-counts/${count.id}`);
  await expect(page.getByTestId('cycle-kpi')).toBeVisible();

  // 页头：返回箭头 + 面包屑来源 + 单号 + 状态/层/周期 Tag；描述不露编码。
  await expect(page.getByRole('button', { name: 'back' })).toBeVisible();
  await expect(page.getByRole('link', { name: '循环盘点记录', exact: true })).toBeVisible();
  await expect(page.getByTestId('pro-page-header').getByText(count.number, { exact: true }).first()).toBeVisible();
  await expect(page.getByText('进行中', { exact: true }).first()).toBeVisible();
  await expect(page.getByText('聚合层', { exact: true }).first()).toBeVisible();
  await expect(page.getByText('月盘', { exact: true }).first()).toBeVisible();
  await expect(page.getByTestId('pro-page-header')).not.toContainText(seed.warehouseCode);

  // 4 KPI：进度 0/3 行、差异 0 行、差异合计 0、锁定 3 格。
  const kpi = page.getByTestId('cycle-kpi');
  await expect(kpi.getByTestId('cycle-kpi-progress-value')).toHaveText(/0 \/ 3\s*行/);
  await expect(kpi.getByTestId('cycle-kpi-changed-value')).toHaveText(/^0\s*行$/);
  await expect(kpi.getByTestId('cycle-kpi-delta-value')).toHaveText(/0\s*包\s*0\.0000\s*吨/);
  await expect(kpi.getByTestId('cycle-kpi-locked-value')).toHaveText(/3\s*格/);

  // 进行中信息条；概览紧凑，终态字段未出现。
  await expect(
    page.getByText('本次抽中的库存格在回写/作废前暂停本层数量变动；其他库存格、其他仓库不受影响。', {
      exact: true,
    }),
  ).toBeVisible();
  await expect(page.getByText('盘点概览', { exact: true })).toBeVisible();
  await expect(page.getByText('完成时间', { exact: true })).toHaveCount(0);
  await expect(page.getByText('回写原因', { exact: true })).toHaveCount(0);

  const rows = page.locator('tbody tr[data-row-key]');
  await expect(rows).toHaveCount(3);
  const rowStock = rows.filter({ hasText: seed.stock.name });
  const rowGain = rows.filter({ hasText: seed.zeroBook.name });
  const rowEven = rows.filter({ hasText: seed.unchanged.name });
  await expect(rowStock.getByTestId('cycle-line-status')).toHaveText('未盘');
  await expect(rowStock.getByTestId('cycle-line-zero-book')).toHaveCount(0);
  await expect(rowGain.getByTestId('cycle-line-status')).toHaveText('未盘');
  await expect(rowGain.getByTestId('cycle-line-zero-book')).toHaveText('零账面');
  await expect(rowEven.getByTestId('cycle-line-status')).toHaveText('未盘');

  // 零账面实盘 > 0 = 有差异（盘盈）；零账面只是附加标签。
  const gainDrawer = await openReading(page, rowGain, '实盘录入');
  await saveReading(page, gainDrawer, { 实盘包数: '2', 实盘总吨数: '0.6' });
  await expect(rowGain.getByTestId('cycle-line-status')).toHaveText('有差异（盘盈）');
  await expect(rowGain.getByTestId('cycle-line-zero-book')).toHaveText('零账面');
  await expect(rowGain.getByRole('button', { name: '修改', exact: true })).toBeVisible();

  // 实盘 = 快照 → 已盘；实盘 ≠ 快照 → 有差异。
  const evenDrawer = await openReading(page, rowEven, '实盘录入');
  await saveReading(page, evenDrawer, { 实盘包数: '3', 实盘总吨数: '0.9' });
  await expect(rowEven.getByTestId('cycle-line-status')).toHaveText('已盘');
  const stockDrawer = await openReading(page, rowStock, '实盘录入');
  await saveReading(page, stockDrawer, { 实盘包数: '5', 实盘总吨数: '1.5' });
  await expect(rowStock.getByTestId('cycle-line-status')).toHaveText('有差异');

  await expect(kpi.getByTestId('cycle-kpi-progress-value')).toHaveText(/3 \/ 3\s*行/);
  await expect(kpi.getByTestId('cycle-kpi-changed-value')).toHaveText(/^2\s*行$/);
  await expect(kpi.getByTestId('cycle-kpi-delta-value')).toHaveText(/\+1\s*包\s*\+0\.3000\s*吨/);

  // P17：全部/未盘/有差异 服务端筛选只收窄明细，KPI 仍按整单统计。
  const lineFilter = page.getByTestId('cycle-line-filter');
  await lineFilter.getByText(/^未盘/).click();
  await expect(page.locator('tbody tr[data-row-key]')).toHaveCount(0);
  await expect(kpi.getByTestId('cycle-kpi-changed-value')).toHaveText(/^2\s*行$/);
  await lineFilter.getByText(/^有差异/).click();
  await expect(page.locator('tbody tr[data-row-key]')).toHaveCount(2);
  await lineFilter.getByText(/^全部/).click();
  await expect(page.locator('tbody tr[data-row-key]')).toHaveCount(3);

  // 进行中底部操作条：左进度/锁格，右“更多”+ 唯一 primary。
  const footer = page.getByTestId('cycle-count-action-bar');
  await expect(footer).toContainText('已录 3 / 3 行；回写后释放 3 个库存格');
  await expect(footer.getByRole('button', { name: '核对差异并回写', exact: true })).toBeVisible();
  await footer.getByRole('button', { name: /更多/ }).click();
  const menuItems = page.locator('.ant-dropdown:visible .ant-dropdown-menu-item');
  await expect(menuItems).toHaveCount(1);
  await expect(menuItems.first()).toHaveText('作废');
  await page.keyboard.press('Escape');

  // 1440/1280 页面无横滚；聚合层 9 列在 1280 完整可见。
  await screenshotWidths(page, 'p6-4-cycle-detail-counting');
  for (const title of ['货主', '商品', '系统包数', '系统吨数', '实盘包数', '实盘吨数', '差异（包 / 吨）', '状态', '操作'])
    await expect(page.getByRole('columnheader', { name: title })).toBeVisible();

  // 回写先预览，阻断项禁用提交；只写差异、零差异不写流水。
  await footer.getByRole('button', { name: '核对差异并回写', exact: true }).click();
  const postDrawer = page.locator('.ant-drawer').filter({ hasText: '核对差异并回写' });
  await expect(postDrawer).toBeVisible();
  await expect(postDrawer).toContainText('差异 2 行');
  await postDrawer.getByLabel('回写原因', { exact: true }).fill('盘盈与盘亏确认');
  const posted = page.waitForResponse(
    (response) =>
      response.request().method() === 'POST' &&
      response.url().includes(`/api/v1/cycle-counts/${count.id}/post`),
  );
  await postDrawer.getByRole('button', { name: '人工确认并回写库存', exact: true }).click();
  expect((await posted).ok()).toBe(true);

  // 终态：信息条切换、无底部操作条、明细操作列 —。
  await expect(page.getByText('本次抽中的库存格已释放；盘点结果只读。', { exact: true })).toBeVisible();
  await expect(page.getByTestId('cycle-count-action-bar')).toHaveCount(0);
  await expect(page.getByTestId('cycle-line-readonly')).toHaveCount(3);
  await expect(page.getByText('已完成', { exact: true }).first()).toBeVisible();
  await expect(page.getByText('完成时间', { exact: true })).toBeVisible();
  await expect(page.getByText('回写原因', { exact: true })).toBeVisible();
  await screenshotWidths(page, 'p6-4-cycle-detail-completed');

  const db = e2eDatabase();
  try {
    const stock = async (code: string) =>
      db.get(
        'SELECT packages,weight_tonnes FROM stock_aggregate WHERE warehouse_code=? AND product_code=? AND source_del_flag=0',
        [seed.warehouseCode, code],
      );
    expect(Number((await stock(seed.stock.code))?.packages)).toBe(5);
    expect(String((await stock(seed.stock.code))?.weight_tonnes)).toBe('1.5000');
    expect(Number((await stock(seed.zeroBook.code))?.packages)).toBe(2);
    expect(String((await stock(seed.zeroBook.code))?.weight_tonnes)).toBe('0.6000');
    expect(Number((await stock(seed.unchanged.code))?.packages)).toBe(3);
    expect(String((await stock(seed.unchanged.code))?.weight_tonnes)).toBe('0.9000');
    const journal = async (code: string) =>
      Number(
        (
          await db.get(
            'SELECT COUNT(*) AS n FROM stock_journal WHERE warehouse_code=? AND product_code=?',
            [seed.warehouseCode, code],
          )
        )?.n,
      );
    expect(await journal(seed.stock.code)).toBeGreaterThanOrEqual(1);
    expect(await journal(seed.zeroBook.code)).toBeGreaterThanOrEqual(1);
    expect(await journal(seed.unchanged.code)).toBe(0);
    expect(
      Number(
        (
          await db.get(
            'SELECT COUNT(*) AS n FROM cycle_count_cells WHERE cycle_count_id=? AND released_at IS NULL',
            [count.id],
          )
        )?.n,
      ),
    ).toBe(0);
  } finally {
    await db.close();
  }
  console.log('P6_4_WEB_CYCLE_DETAIL_AGGREGATE', JSON.stringify({ count: count.number, posted: true }));
});

test('循环盘点详情（件重桶层）：桶键只读、0 件、409 保留输入并按完整行身份刷新', async ({ page }) => {
  test.setTimeout(240000);
  await openApp(page);
  const suffix = randomUUID().slice(0, 8);
  const warehouseResponse = await post(page, '/master/warehouses', { name: `桶盘详情仓-${suffix}` });
  expect(warehouseResponse.status()).toBe(200);
  const warehouseCode = ((await warehouseResponse.json()).data as { code: string }).code;
  const productResponse = await post(page, '/master/products', {
    ownerCode: 'DEMO-SUPPLIER',
    name: `桶盘详情商品-${suffix}`,
    model: '1.5dtex * 38mm',
  });
  expect(productResponse.status()).toBe(200);
  const product = (await productResponse.json()).data as { id: string; code: string };
  const batchResponse = await post(page, '/master/batches', {
    ownerCode: 'DEMO-SUPPLIER',
    productId: product.id,
    batchNo: `D-${suffix}`,
  });
  expect(batchResponse.status()).toBe(200);
  const batchId = ((await batchResponse.json()).data as { id: string }).id;
  const createdReceipt = await post(page, '/inbound', {
    warehouseCode,
    supplierCode: 'DEMO-SUPPLIER',
    lines: [
      {
        productCode: product.id,
        packages: 2,
        weightGrams: 611000,
        measureMode: 'piece_weight',
        batchId,
        grade: '优等品',
        pieceWeightsGrams: [305500, 305500],
      },
    ],
  });
  expect(createdReceipt.status()).toBe(200);
  await confirmReceipt(page, ((await createdReceipt.json()).data as { id: string }).id);

  const created = await post(page, '/cycle-counts', {
    warehouseCode,
    inventoryLayer: 'bucket',
    cycleType: 'monthly',
    scopeKind: 'sample',
    samplePercent: 100,
  });
  expect(created.status()).toBe(200);
  const count = (await created.json()).data as { id: string; number: string };
  await page.goto(`/cycle-counts/${count.id}`);
  await expect(page.getByTestId('cycle-kpi')).toBeVisible();
  await expect(page.getByTestId('cycle-kpi-progress-value')).toHaveText(/0 \/ 1\s*桶/);
  const row = page.locator('tbody tr[data-row-key]').filter({ hasText: `桶盘详情商品-${suffix}` });
  await expect(row).toHaveCount(1);
  await expect(row.getByTestId('cycle-line-status')).toHaveText('未盘');
  await expect(row).toContainText(`D-${suffix}`);
  await expect(row).toContainText('优等品');
  await expect(row).toContainText('305.5 kg');

  const drawer = await openReading(page, row, '逐桶件数');
  await expect(drawer).toContainText('桶键（只读）');
  await expect(drawer).toContainText('305.5 kg');
  await expect(drawer).toContainText('系统件数');
  const pieces = drawer.getByLabel('实盘件数', { exact: true });

  // 模拟版本冲突：输入保留，提示中文；刷新改走 by-key 完整行身份。
  let stale = true;
  await page.route(/\/api\/v1\/cycle-counts\/[^/]+\/bucket-readings$/, async (route) => {
    if (!stale) return route.continue();
    stale = false;
    await route.fulfill({
      status: 409,
      contentType: 'application/json',
      body: JSON.stringify({
        code: 'STALE_READING',
        message: '盘点读数已被修改，请刷新后重试',
        data: null,
        traceId: 'e2e-stale-reading',
      }),
    });
  });
  await pieces.fill('1');
  await drawer.getByRole('button', { name: '保存实盘', exact: true }).click();
  await expect(drawer.getByText('该单据已被修改，请刷新后重试')).toBeVisible();
  await expect(pieces).toHaveValue('1');
  await page.unroute(/\/api\/v1\/cycle-counts\/[^/]+\/bucket-readings$/);

  const byKey = page.waitForRequest(
    (request) =>
      request.method() === 'GET' &&
      request.url().includes('/lines/by-key') &&
      request.url().includes('pieceWeightGrams=305500'),
  );
  await drawer.getByRole('button', { name: '刷新已保存值', exact: true }).click();
  const request = await byKey;
  const query = new URL(request.url()).searchParams;
  expect(query.get('ownerCode')).toBe('DEMO-SUPPLIER');
  expect(query.get('productCode')).toBe(product.code);
  expect(query.get('batchId')).toBe(batchId);
  expect(query.get('grade')).toBe('优等品');
  expect(query.get('pieceWeightGrams')).toBe('305500');
  await expect(drawer.getByText('该单据已被修改，请刷新后重试')).toHaveCount(0);

  await drawer.getByRole('button', { name: '保存实盘', exact: true }).click();
  await expect(drawer).toHaveCount(0);
  await expect(row.getByTestId('cycle-line-status')).toHaveText('有差异');
  await expect(row.getByRole('button', { name: '修改', exact: true })).toBeVisible();

  // 0 件允许，空 = 未盘（未保存前状态仍为未盘）。
  await row.getByRole('button', { name: '修改', exact: true }).click();
  const zeroDrawer = page.locator('.ant-drawer').filter({ hasText: '逐桶件数' });
  await expect(zeroDrawer.getByLabel('实盘件数', { exact: true })).toHaveValue('1');
  await saveReading(page, zeroDrawer, { 实盘件数: '0' });
  await expect(row.getByTestId('cycle-line-status')).toHaveText('有差异');
  await row.getByRole('button', { name: '修改', exact: true }).click();
  const savedZero = page.locator('.ant-drawer').filter({ hasText: '逐桶件数' });
  await expect(savedZero).toContainText('当前已保存：0 件');
  await page.keyboard.press('Escape');

  // 1280：桶层可表内横滚，但状态/操作固定可见，页面本身无横滚。
  await screenshotWidths(page, 'p6-4-cycle-detail-bucket');
  await expect(page.getByRole('columnheader', { name: '状态' })).toBeVisible();
  await expect(page.getByRole('columnheader', { name: '操作' })).toBeVisible();
  console.log('P6_4_WEB_CYCLE_DETAIL_BUCKET', JSON.stringify({ count: count.number }));
});

test('循环盘点详情：404 结果态提供返回列表入口', async ({ page }) => {
  await openApp(page);
  await page.goto('/cycle-counts/00000000-0000-0000-0000-000000000000');
  await expect(page.getByText('循环盘点不存在或已被删除', { exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: '返回循环盘点列表', exact: true })).toBeVisible();
  await expect(page.getByRole('columnheader')).toHaveCount(0);
});
