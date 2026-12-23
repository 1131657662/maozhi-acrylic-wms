import { randomUUID } from 'node:crypto';
import { expect, type Page } from '@playwright/test';
import { test } from './list-test';
import { confirmReceipt, e2eDatabase, post } from './inventory-helpers';
import { insertStockCell } from '../../scripts/stock-fixture';
import { E2E_WEB_ORIGIN } from '../../scripts/e2e-endpoints';

async function openApp(page: Page) {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: '工作台', exact: true })).toBeVisible({ timeout: 120000 });
}

async function pickMaster(drawer: ReturnType<Page['locator']>, label: string, keyword: string, option: string) {
  await drawer.getByLabel(label, { exact: true }).fill(keyword);
  await drawer
    .page()
    .locator('.ant-select-dropdown:visible .ant-select-item-option')
    .filter({ hasText: option })
    .first()
    .click();
}

async function aggregateCell(roughArea: string) {
  const db = e2eDatabase();
  try {
    const suffix = randomUUID().slice(0, 8);
    const code = `CC-${suffix}`;
    const name = `循环盘点商品-${suffix}`;
    const owner = String((await db.get('SELECT code FROM master_owners WHERE is_default=1'))?.code);
    await db.run(
      'INSERT INTO master_warehouses(code,name,created_at,updated_at) VALUES(?,?,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3))',
      [code, `循环盘点仓-${suffix}`],
    );
    await db.run(
      `INSERT INTO master_products(code,id,owner_code,name,active,created_at,updated_at,source_kind,source_del_flag,inventory_eligible)
       VALUES(?,?,?,?,1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3),'erp-product',0,1)`,
      [code, randomUUID(), owner, name],
    );
    await insertStockCell(db, { warehouseCode: code, ownerCode: owner, productCode: code, packages: 6, tonnes: 1.8, roughArea });
    return { warehouseCode: code, warehouseName: `循环盘点仓-${suffix}`, productCode: code, productName: name, owner };
  } finally {
    await db.close();
  }
}

async function screenshotWidths(page: Page, name: string) {
  for (const width of [1440, 1280]) {
    await page.setViewportSize({ width, height: 960 });
    await page.evaluate(() => window.scrollTo(0, 0));
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
    await page.screenshot({ path: `.local/evidence/${name}-${width}.png`, fullPage: true, animations: 'disabled' });
  }
}

async function createByArea(page: Page, cell: Awaited<ReturnType<typeof aggregateCell>>, area: string) {
  await page.goto('/cycle-counts');
  await expect(page.locator('main').getByText('循环盘点', { exact: true }).first()).toBeVisible();
  await page.getByTestId('cycle-create').click();
  const drawer = page.locator('.ant-drawer').filter({ hasText: '新建循环盘点' });
  await expect(drawer).toBeVisible();
  await pickMaster(drawer, '盘点仓库', cell.warehouseCode, cell.warehouseName);
  await drawer.getByLabel('区域', { exact: true }).fill(area);
  await drawer.getByLabel('区域', { exact: true }).press('Tab');
  const created = page.waitForResponse(
    (response) =>
      response.request().method() === 'POST' && new URL(response.url()).pathname === '/api/v1/cycle-counts',
  );
  await drawer.getByRole('button', { name: '新建循环盘点', exact: true }).click();
  const review = page.locator('.ant-modal').filter({ hasText: '核对循环盘点范围' });
  await expect(review).toBeVisible();
  await expect(review).toContainText(cell.warehouseName);
  await expect(review).toContainText(area);
  await review.getByRole('button', { name: '确认新建循环盘点', exact: true }).click();
  const response = await created;
  expect(response.ok()).toBe(true);
  const body = (await response.json()).data as { id: string; number: string };
  await expect(page).toHaveURL(new RegExp(`/cycle-counts/${body.id}`));
  return body;
}

test('循环盘点（按包数和吨数登记）：按区域抽盘、只锁抽中格、录实盘、预览回写并推进到期', async ({ page }) => {
  test.setTimeout(240000);
  await openApp(page);
  const cell = await aggregateCell('A区');
  const count = await createByArea(page, cell, 'A区');
  await expect(page.getByTestId('pro-page-header').getByText(count.number, { exact: true }).first()).toBeVisible();
  await expect(page.getByText('盘点中', { exact: true }).first()).toBeVisible();
  await expect(page.getByText('按包数和吨数盘点', { exact: true }).first()).toBeVisible();
  const line = page.locator('tbody tr[data-row-key]').filter({ hasText: cell.productName });
  await expect(line).toHaveCount(1);
  await expect(line.getByTestId('cycle-line-status')).toHaveText('未盘');

  await line.getByRole('button', { name: '录入', exact: true }).click();
  const reading = page.locator('.ant-drawer').filter({ hasText: '实盘录入' });
  await reading.getByLabel('实盘包数', { exact: true }).fill('5');
  await expect(reading.getByLabel('实盘总吨数', { exact: true })).toHaveValue('1.5000');
  await expect(reading.getByTestId('cycle-weight-restore')).toBeVisible();
  await expect(reading.getByTestId('cycle-weight-source')).toContainText('按比例建议');
  await reading.getByLabel('实盘总吨数', { exact: true }).fill('1.5');
  await reading.getByRole('button', { name: '保存实盘', exact: true }).click();
  await expect(reading).toHaveCount(0);
  await expect(line.getByTestId('cycle-line-status')).toHaveText('有差异');
  await expect(line.getByTestId('cycle-line-delta')).toContainText('-1');

  await page.getByRole('button', { name: '核对差异并更新库存', exact: true }).click();
  const postDrawer = page.locator('.ant-drawer').filter({ hasText: '核对差异并更新库存' });
  await expect(postDrawer).toBeVisible();
  await expect(postDrawer).toContainText('差异 1 行');
  await postDrawer.getByLabel('更新库存原因', { exact: true }).fill('抽盘差异确认');
  const posted = page.waitForResponse(
    (response) =>
      response.request().method() === 'POST' &&
      response.url().includes(`/api/v1/cycle-counts/${count.id}/post`),
  );
  await postDrawer.getByRole('button', { name: '确认并按实盘结果更新库存', exact: true }).click();
  expect((await posted).ok()).toBe(true);
  await expect(page.getByText('已完成', { exact: true }).first()).toBeVisible();
  await expect(line.getByTestId('cycle-line-status')).toHaveText('有差异');
  await expect(page.getByTestId('object-audit-timeline')).toContainText('新建循环盘点');
  await page.getByTestId('object-audit-timeline').getByRole('button', { name: '刷新记录' }).click();
  await expect(page.getByTestId('object-audit-timeline')).toContainText('将循环盘点结果记入库存账');
  await screenshotWidths(page, 'p3-0e-cycle-count');

  const db = e2eDatabase();
  try {
    const stock = await db.get(
      'SELECT packages,weight_tonnes FROM stock_aggregate WHERE warehouse_code=? AND product_code=? AND source_del_flag=0',
      [cell.warehouseCode, cell.productCode],
    );
    expect(Number(stock?.packages)).toBe(5);
    expect(String(stock?.weight_tonnes)).toBe('1.5000');
    await db.run('UPDATE cycle_counts SET next_due_on=? WHERE id=?', ['2000-01-01', count.id]);
  } finally {
    await db.close();
  }
  await page.goto('/cycle-counts');
  const due = page.getByTestId('cycle-schedule').locator('tbody tr').filter({ hasText: cell.warehouseName });
  await expect(due).toContainText('已到期');
  await expect(due).toContainText('月盘');
  await expect(page.locator('tbody tr[data-row-key]').filter({ hasText: count.number })).toHaveCount(1);

  // 同仓第二张（已完成释放后可再建）：作废释放库存格且不改库存。
  const second = await createByArea(page, cell, 'A区');
  await page.getByTestId('cycle-count-action-bar').getByRole('button', { name: /更多/ }).click();
  await page.getByRole('menuitem', { name: '作废', exact: true }).click();
  // OVR-8 A3：作废循环盘点走 Dialog。
  const voidDialog = page.getByRole('dialog').filter({ hasText: '作废循环盘点' });
  await voidDialog.getByLabel('作废原因', { exact: true }).fill('抽盘范围调整');
  await voidDialog.getByRole('button', { name: '确认作废', exact: true }).click();
  await expect(page.getByText('已作废', { exact: true }).first()).toBeVisible();
  const db2 = e2eDatabase();
  try {
    expect(
      Number(
        (
          await db2.get('SELECT packages FROM stock_aggregate WHERE warehouse_code=? AND product_code=?', [
            cell.warehouseCode,
            cell.productCode,
          ])
        )?.packages,
      ),
    ).toBe(5);
    expect(
      Number(
        (
          await db2.get('SELECT COUNT(*) AS n FROM cycle_count_cells WHERE cycle_count_id=? AND released_at IS NULL', [
            second.id,
          ])
        )?.n,
      ),
    ).toBe(0);
  } finally {
    await db2.close();
  }
  console.log('P3_0E_WEB_CYCLE_AGGREGATE', JSON.stringify({ count: count.number, posted: true, voided: true }));
});

test('循环盘点（按件重登记）：按完整桶键逐桶盘件数、回写只改实桶', async ({ page }) => {
  test.setTimeout(240000);
  await openApp(page);
  const suffix = randomUUID().slice(0, 8);
  const warehouse = await post(page, '/master/warehouses', { name: `桶盘仓-${suffix}` });
  expect(warehouse.status()).toBe(200);
  const warehouseCode = ((await warehouse.json()).data as { code: string }).code;
  const product = await post(page, '/master/products', {
    ownerCode: 'DEMO-SUPPLIER',
    name: `桶盘商品-${suffix}`,
    model: '1.5dtex * 38mm',
  });
  expect(product.status()).toBe(200);
  const productId = ((await product.json()).data as { id: string }).id;
  const batch = await post(page, '/master/batches', {
    ownerCode: 'DEMO-SUPPLIER',
    productId,
    batchNo: `C-${suffix}`,
  });
  expect(batch.status()).toBe(200);
  const batchId = ((await batch.json()).data as { id: string }).id;
  const created = await post(page, '/inbound', {
    warehouseCode,
    supplierCode: 'DEMO-SUPPLIER',
    lines: [
      {
        productCode: productId,
        packages: 2,
        weightGrams: 611000,
        measureMode: 'piece_weight',
        batchId,
        grade: '优等品',
        pieceWeightsGrams: [305500, 305500],
      },
    ],
  });
  expect(created.status()).toBe(200);
  const receiptId = ((await created.json()).data as { id: string }).id;
  await confirmReceipt(page, receiptId);

  await page.goto('/cycle-counts');
  await page.getByTestId('cycle-create').click();
  const drawer = page.locator('.ant-drawer').filter({ hasText: '新建循环盘点' });
  await pickMaster(drawer, '盘点仓库', warehouseCode, `桶盘仓-${suffix}`);
  await drawer.getByLabel('计量方式', { exact: true }).click();
  await page.locator('.ant-select-dropdown:visible .ant-select-item-option').filter({ hasText: '按件重盘点' }).first().click();
  await drawer.getByLabel('抽盘范围', { exact: true }).click();
  await page.locator('.ant-select-dropdown:visible .ant-select-item-option').filter({ hasText: '随机抽盘' }).first().click();
  await drawer.getByLabel('随机比例（%）', { exact: true }).fill('100');
  const responsePromise = page.waitForResponse(
    (response) =>
      response.request().method() === 'POST' && new URL(response.url()).pathname === '/api/v1/cycle-counts',
  );
  await drawer.getByRole('button', { name: '新建循环盘点', exact: true }).click();
  const review = page.locator('.ant-modal').filter({ hasText: '核对循环盘点范围' });
  await expect(review).toBeVisible();
  await review.getByRole('button', { name: '确认新建循环盘点', exact: true }).click();
  const response = await responsePromise;
  expect(response.ok()).toBe(true);
  const count = (await response.json()).data as { id: string; number: string };
  await expect(page).toHaveURL(new RegExp(`/cycle-counts/${count.id}`));
  const line = page.locator('tbody tr[data-row-key]').filter({ hasText: `桶盘商品-${suffix}` });
  await expect(line).toContainText(`C-${suffix}`);
  await expect(line).toContainText('优等品');
  await expect(line).toContainText('305.5 kg');
  await line.getByRole('button', { name: '录入', exact: true }).click();
  const reading = page.locator('.ant-drawer').filter({ hasText: '按件重录入件数' });
  await reading.getByLabel('实盘件数', { exact: true }).fill('1');
  await reading.getByRole('button', { name: '保存实盘', exact: true }).click();
  await expect(reading).toHaveCount(0);
  await page.getByRole('button', { name: '核对差异并更新库存', exact: true }).click();
  const postDrawer = page.locator('.ant-drawer').filter({ hasText: '核对差异并更新库存' });
  await expect(postDrawer).toContainText('差异 1 桶');
  await postDrawer.getByLabel('更新库存原因', { exact: true }).fill('桶层抽盘差异');
  const posted = page.waitForResponse(
    (response) =>
      response.request().method() === 'POST' &&
      response.url().includes(`/api/v1/cycle-counts/${count.id}/post`),
  );
  await postDrawer.getByRole('button', { name: '确认并按实盘结果更新库存', exact: true }).click();
  expect((await posted).ok()).toBe(true);
  await expect(page.getByText('已完成', { exact: true }).first()).toBeVisible();
  const filtered = await page.request.get('/api/v1/cycle-counts?inventoryLayer=bucket&pageSize=100');
  expect(filtered.ok()).toBe(true);
  const filteredBody = (await filtered.json()).data as {
    items: { id: string; inventoryLayer: string }[];
  };
  expect(filteredBody.items.some((item) => item.id === count.id)).toBe(true);
  expect(filteredBody.items.every((item) => item.inventoryLayer === 'bucket')).toBe(true);
  const db = e2eDatabase();
  try {
    const bucket = await db.get(
      'SELECT pieces FROM stock_buckets WHERE warehouse_code=? AND piece_weight_grams=305500 AND is_shadow=0',
      [warehouseCode],
    );
    expect(Number(bucket?.pieces)).toBe(1);
    expect(
      await db.get('SELECT 1 FROM stock_aggregate WHERE warehouse_code=? AND source_del_flag=0', [warehouseCode]),
    ).toBeUndefined();
    expect(
      Number(
        (
          await db.get('SELECT COUNT(*) AS n FROM stock_journal WHERE warehouse_code=? AND inventory_layer=?', [
            warehouseCode,
            'bucket',
          ])
        )?.n,
      ),
    ).toBeGreaterThanOrEqual(1);
  } finally {
    await db.close();
  }
  await screenshotWidths(page, 'p3-0e-cycle-count-bucket');
  console.log('P3_0E_WEB_CYCLE_BUCKET', JSON.stringify({ count: count.number, pieces: 1 }));
});

test('P19 循环列表未盘/差异筛选：高级筛选/URL/chips，整单统计与详情筛选不变', async ({ page }) => {
  test.setTimeout(300000);
  await openApp(page);
  const db = e2eDatabase();
  let unrecorded: { id: string; number: string } | undefined;
  try {
    const suffix = randomUUID().slice(0, 8);
    const warehouseCode = `CCF-${suffix}`;
    const warehouseName = `循环筛选仓-${suffix}`;
    const owner = String((await db.get('SELECT code FROM master_owners WHERE is_default=1'))?.code);
    const productCode = `CCF-${suffix}-P`;
    const productName = `循环筛选商品-${suffix}`;
    await db.run(
      'INSERT INTO master_warehouses(code,name,created_at,updated_at) VALUES(?,?,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3))',
      [warehouseCode, warehouseName],
    );
    await db.run(
      `INSERT INTO master_products(code,id,owner_code,name,active,created_at,updated_at,source_kind,source_del_flag,inventory_eligible)
       VALUES(?,?,?,?,1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3),'erp-product',0,1)`,
      [productCode, randomUUID(), owner, productName],
    );
    await insertStockCell(db, { warehouseCode, ownerCode: owner, productCode, packages: 6, tonnes: 1.8 });
    const payload = {
      warehouseCode,
      inventoryLayer: 'aggregate',
      cycleType: 'monthly',
      scopeKind: 'products',
      productCodes: [productCode],
    };
    // B：录差异后完成；A：其后同仓新建、保留未盘（同仓同层互斥只存在于进行中）。
    const createdChanged = await post(page, '/cycle-counts', payload);
    expect(createdChanged.status()).toBe(200);
    const changed = (await createdChanged.json()).data as { id: string; number: string };
    const reading = await page.request.put(`/api/v1/cycle-counts/${changed.id}/readings`, {
      headers: { Origin: E2E_WEB_ORIGIN, 'Idempotency-Key': randomUUID() },
      data: {
        ownerCode: owner,
        productCode,
        actual: { packages: 5, weightGrams: 1_500_000 },
        expectedRevision: 0,
        weightSource: 'manual',
      },
    });
    expect(reading.status()).toBe(200);
    const previewResponse = await page.request.get(`/api/v1/cycle-counts/${changed.id}/preview`);
    const preview = (await previewResponse.json()).data as {
      token: string;
      cycleCount: { revision: number };
    };
    const posted = await post(page, `/cycle-counts/${changed.id}/post`, {
      expectedToken: preview.token,
      expectedRevision: preview.cycleCount.revision,
      reason: 'P19 循环列表筛选夹具回写',
    });
    expect(posted.status()).toBe(200);
    const createdUnrecorded = await post(page, '/cycle-counts', payload);
    expect(createdUnrecorded.status()).toBe(200);
    unrecorded = (await createdUnrecorded.json()).data as { id: string; number: string };

    await page.goto(`/cycle-counts?warehouseCode=${warehouseCode}&pageSize=100`);
    const listRows = page.locator('tbody tr[data-row-key]');
    await expect(listRows.filter({ hasText: unrecorded.number })).toHaveCount(1);
    await expect(listRows.filter({ hasText: changed.number })).toHaveCount(1);
    // 高级筛选：含未盘行。
    await page.getByRole('button', { name: '高级筛选', exact: true }).click();
    let advanced = page.locator('.ant-drawer').filter({ hasText: '高级筛选' });
    await advanced.getByLabel('单据筛选', { exact: true }).click();
    await page
      .locator('.ant-select-dropdown:visible .ant-select-item-option')
      .filter({ hasText: '含未盘行' })
      .first()
      .click();
    await advanced.getByRole('button', { name: /应\s*用/ }).click();
    await expect(page).toHaveURL(/filter=unrecorded/);
    await expect(page.getByTestId('cycle-chips')).toContainText('单据：含未盘行');
    await expect(listRows.filter({ hasText: unrecorded.number })).toHaveCount(1);
    await expect(listRows.filter({ hasText: changed.number })).toHaveCount(0);
    // 高级筛选：含差异行。
    await page.getByRole('button', { name: '高级筛选', exact: true }).click();
    advanced = page.locator('.ant-drawer').filter({ hasText: '高级筛选' });
    await advanced.getByLabel('单据筛选', { exact: true }).click();
    await page
      .locator('.ant-select-dropdown:visible .ant-select-item-option')
      .filter({ hasText: '含差异行' })
      .first()
      .click();
    await advanced.getByRole('button', { name: /应\s*用/ }).click();
    await expect(page).toHaveURL(/filter=changed/);
    await expect(page.getByTestId('cycle-chips')).toContainText('单据：含差异行');
    await expect(listRows.filter({ hasText: changed.number })).toHaveCount(1);
    await expect(listRows.filter({ hasText: unrecorded.number })).toHaveCount(0);
    // 移除筛选 chip 后恢复全部单据。
    await page
      .getByTestId('cycle-chips')
      .locator('.ant-tag')
      .filter({ hasText: '单据：含差异行' })
      .locator('.ant-tag-close-icon')
      .click();
    await expect(page).not.toHaveURL(/filter=/);
    await expect(listRows.filter({ hasText: unrecorded.number })).toHaveCount(1);
    await expect(listRows.filter({ hasText: changed.number })).toHaveCount(1);
    // 详情筛选保持独立，整单统计（差异行数）不因列表筛选改变。
    await page.getByRole('link', { name: changed.number, exact: true }).click();
    await expect(page).toHaveURL(`/cycle-counts/${changed.id}`);
    await expect(page.getByTestId('cycle-kpi-progress-value')).toHaveText(/1 \/ 1\s*行/);
    await expect(page.getByTestId('cycle-kpi-changed-value')).toHaveText(/^1\s*行$/);
    const lineFilter = page.getByTestId('cycle-line-filter');
    await lineFilter.getByText(/^有差异/).click();
    await expect(page.locator('tbody tr[data-row-key]')).toHaveCount(1);
    await lineFilter.getByText(/^未盘/).click();
    await expect(page.locator('tbody tr[data-row-key]')).toHaveCount(0);
    await expect(page.getByTestId('cycle-kpi-changed-value')).toHaveText(/^1\s*行$/);
    // URL 直接恢复列表筛选。
    await page.goto(`/cycle-counts?filter=unrecorded&warehouseCode=${warehouseCode}&pageSize=100`);
    await expect(page.getByTestId('cycle-chips')).toContainText('单据：含未盘行');
    await expect(page.locator('tbody tr[data-row-key]').filter({ hasText: unrecorded.number })).toHaveCount(1);
    await expect(page.locator('tbody tr[data-row-key]').filter({ hasText: changed.number })).toHaveCount(0);
  } finally {
    if (unrecorded) {
      const head = (await (await page.request.get(`/api/v1/cycle-counts/${unrecorded.id}`)).json()).data as {
        status: string;
        revision: number;
      };
      if (head.status === 'counting')
        await post(page, `/cycle-counts/${unrecorded.id}/void`, {
          expectedRevision: head.revision,
          reason: 'P19 循环列表筛选用例收尾',
        }).catch(() => {});
    }
    await db.close();
  }
});
