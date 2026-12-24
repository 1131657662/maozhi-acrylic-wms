import { randomUUID } from 'node:crypto';
import { expect, type Page } from '@playwright/test';
import { test } from './list-test';
import { e2eDatabase, post, screenshotWidths } from './inventory-helpers';
import { masterOption } from './master-search-helpers';
import { publicStocktakeSchema, stocktakeCopy } from '@wms/contracts';
import type { Database } from '../../apps/api/src/db/mysql';
import { E2E_WEB_ORIGIN } from '../../scripts/e2e-endpoints';

interface SeededBucket {
  product: { id: string; name: string };
  warehouse: { code: string; name: string };
}

async function openApp(page: Page) {
  // 先打开工作台等 Umi dev server 编译并挂上 /api 代理，避免首个请求被 SPA 回退成 HTML。
  await page.goto('/');
  await expect(page.getByRole('heading', { name: '工作台', exact: true })).toBeVisible({ timeout: 120000 });
}

async function createWarehouse(page: Page, name: string) {
  const response = await post(page, '/master/warehouses', { name });
  expect(response.status()).toBe(200);
  return (await response.json()).data as { code: string; name: string };
}

async function createProduct(page: Page, name: string) {
  const response = await post(page, '/master/products', {
    ownerCode: 'DEMO-SUPPLIER',
    name,
    model: '1.5dtex * 38mm',
  });
  expect(response.status()).toBe(200);
  return (await response.json()).data as { id: string; name: string };
}

/** 按件重确认入库：300 kg ×2 + 302.5 kg ×2，生成两个实桶。 */
async function seedBuckets(page: Page, suffix: string): Promise<SeededBucket> {
  const product = await createProduct(page, `桶盘-${suffix}`);
  const warehouse = await createWarehouse(page, `桶盘仓-${suffix}`);
  const created = await post(page, '/inbound', {
    warehouseCode: warehouse.code,
    supplierCode: 'DEMO-SUPPLIER',
    lines: [
      {
        productCode: product.id,
        packages: 4,
        weightGrams: 1_205_000,
        measureMode: 'piece_weight',
        pieceWeightsGrams: [300_000, 300_000, 302_500, 302_500],
      },
    ],
  });
  expect(created.status()).toBe(200);
  const receiptId = (await created.json()).data.id as string;
  expect((await post(page, `/inbound/${receiptId}/confirm`, {})).status()).toBe(200);
  return { product, warehouse };
}

async function createBucketTake(page: Page, warehouseCode: string) {
  const response = await post(page, '/stocktakes', { warehouseCode, inventoryLayer: 'bucket' });
  expect(response.status()).toBe(200);
  return publicStocktakeSchema.parse((await response.json()).data);
}

async function bucketPieces(db: Database, productName: string) {
  const rows = await db.all(
    `SELECT b.pieces FROM stock_buckets b JOIN master_products p ON p.id=b.product_id
     WHERE p.name=? AND b.is_shadow=0 ORDER BY b.piece_weight_grams`,
    [productName],
  );
  return rows.map((row) => Number(row.pieces));
}

async function aggregateSnapshot(db: Database) {
  return db.get(
    `SELECT (SELECT COUNT(*) FROM stock_aggregate) AS stockRows,
     (SELECT COALESCE(SUM(packages),0) FROM stock_aggregate) AS packages,
     (SELECT COALESCE(SUM(weight_tonnes),0) FROM stock_aggregate) AS tonnes,
     (SELECT COUNT(*) FROM stock_journal WHERE inventory_layer='aggregate') AS aggregateJournals,
     (SELECT COALESCE(SUM(packages_delta),0) FROM stock_journal WHERE inventory_layer='aggregate') AS aggregateDelta`,
  );
}

test('P3-3b2b1 桶层盘点：按桶键计数、差异回写、作废、导出禁用与列表分层', async ({ page }) => {
  test.setTimeout(180000);
  const db = e2eDatabase();
  try {
    const suffix = randomUUID().slice(0, 8);
    await openApp(page);
    const seeded = await seedBuckets(page, suffix);

    await page.goto('/stocktakes/new');
    await page.getByLabel('盘点仓库', { exact: true }).fill(seeded.warehouse.code);
    await masterOption(page, seeded.warehouse.name, seeded.warehouse.code).click();
    await page.getByLabel(stocktakeCopy.layer, { exact: true }).click();
    await page.getByTitle(stocktakeCopy.layerBucket, { exact: true }).click();
    await expect(page.getByText(stocktakeCopy.bucketOnlyHint)).toBeVisible();
    await expect(page.getByText(stocktakeCopy.bucketBlindUnsupported)).toBeVisible();
    await expect(page.getByText(stocktakeCopy.open, { exact: true })).toBeVisible();
    await screenshotWidths(page, 'p3-3b2b1-stocktake-create');

    // P17：确认对话框（OVR-8 A1）是唯一提交入口。
    await page.getByRole('button', { name: '核对并开始盘点', exact: true }).click();
    const startConfirm = page.getByRole('dialog').filter({ hasText: '确认盘点范围' });
    await expect(startConfirm).toBeVisible();
    await expect(startConfirm).toContainText(stocktakeCopy.layerBucket);
    await expect(startConfirm).toContainText('全部商品');
    const creation = page.waitForResponse((r) => r.url().endsWith('/stocktakes') && r.request().method() === 'POST');
    await startConfirm.getByRole('button', { name: '开始盘点', exact: true }).click();
    const created = await creation;
    expect(created.status()).toBe(200);
    const take = publicStocktakeSchema.parse((await created.json()).data);
    expect(take.inventoryLayer).toBe('bucket');
    expect(take.mode).toBe('open');
    await expect(page).toHaveURL(`/stocktakes/${take.id}`);
    await expect(page.getByText(stocktakeCopy.layerBucket, { exact: true }).first()).toBeVisible();
    await expect(page.getByText(stocktakeCopy.bucketOnlyHint)).toBeVisible();
    await expect(page.getByText('暂停确认中')).toBeVisible();
    await expect(page.getByRole('button', { name: '登记发现商品', exact: true })).toHaveCount(0);
    await page.getByTestId('stocktake-export-more').click();
    const exportMenu = page.locator('.ant-dropdown-menu').filter({ hasText: stocktakeCopy.exportResult });
    await expect(exportMenu.getByTestId('stocktake-bucket-export')).toContainText(stocktakeCopy.bucketExportUnsupported);
    await expect(exportMenu.getByRole('menuitem', { name: stocktakeCopy.exportBlank })).toHaveAttribute('aria-disabled', 'true');
    await expect(exportMenu.getByRole('menuitem', { name: stocktakeCopy.exportResult })).toHaveAttribute('aria-disabled', 'true');
    await page.keyboard.press('Escape');
    await expect(page.getByRole('columnheader')).toHaveText([
      '商品',
      '型号',
      '批号',
      '等级',
      '单件重量（kg）',
      '系统件数',
      '实盘件数',
      '差异件数',
      '折吨（只读）',
      '操作',
    ]);

    // 明细读取失败可重试。
    await page.route(`**/api/v1/stocktakes/${take.id}/lines**`, (route) =>
      route.fulfill({
        status: 503,
        json: { code: 'UNAVAILABLE', message: '可恢复的测试错误', data: null, traceId: 'p3-3b2b1' },
      }),
    );
    await page.reload();
    await expect(page.getByText('盘点数据加载失败')).toBeVisible();
    await page.unroute(`**/api/v1/stocktakes/${take.id}/lines**`);
    await page.getByRole('button', { name: /^重\s*试$/ }).click();
    await expect(page.getByRole('columnheader', { name: '系统件数' })).toBeVisible();

    const rows = page.locator('tbody tr[data-row-key]');
    await expect(rows).toHaveCount(2);
    await expect(rows.filter({ hasText: '300.0 kg' }).getByTestId('stocktake-bucket-system')).toHaveText('2');
    await expect(rows.filter({ hasText: '302.5 kg' }).getByTestId('stocktake-bucket-system')).toHaveText('2');
    await screenshotWidths(page, 'p3-3b2b1-stocktake-detail');

    // 第一个桶盘亏 1 件，第二个桶盘盈 2 件：差异合计 +0.3050 吨 / +1 件（V09 件重桶吨主件数辅）。
    await rows.filter({ hasText: '300.0 kg' }).getByRole('button', { name: '录入', exact: true }).click();
    let drawer = page.getByRole('dialog');
    await expect(drawer).toContainText('300.0 kg');
    await expect(drawer).toContainText('系统件数');
    await drawer.getByLabel('实盘件数', { exact: true }).fill('1');
    await screenshotWidths(page, 'p3-3b2b1-stocktake-reading');
    await drawer.getByRole('button', { name: '保存实盘', exact: true }).click();
    await expect(drawer).toHaveCount(0);
    const firstRow = rows.filter({ hasText: '300.0 kg' });
    await expect(firstRow.getByTestId('stocktake-bucket-actual')).toHaveText('1');
    await expect(firstRow.getByTestId('stocktake-bucket-delta')).toHaveText('-1');

    await rows.filter({ hasText: '302.5 kg' }).getByRole('button', { name: '录入', exact: true }).click();
    drawer = page.getByRole('dialog');
    await drawer.getByLabel('实盘件数', { exact: true }).fill('4');
    await drawer.getByRole('button', { name: '保存实盘', exact: true }).click();
    await expect(drawer).toHaveCount(0);
    await expect(rows.filter({ hasText: '302.5 kg' }).getByTestId('stocktake-bucket-delta')).toHaveText('+2');
    await expect(page.getByTestId('stocktake-bucket-summary')).toHaveText('盘盈/盘亏：2 桶 / +0.3050 吨 / +1 件');
    await expect(page.getByTestId('stocktake-kpi-delta')).toHaveText(/净差异\s*\+0\.3050\s*吨\s*\+1\s*件/);
    await screenshotWidths(page, 'p3-3b2b1-stocktake-counted');

    const before = await aggregateSnapshot(db);
    await page.getByRole('button', { name: '核对差异并更新库存' }).click();
    drawer = page.getByRole('dialog');
    await expect(drawer.getByText('差异 2 条：+0.3050 吨 / +1 件')).toBeVisible();
    await drawer.getByLabel('更新库存原因', { exact: true }).fill('桶层盘点按完整桶键核对后回写');
    await screenshotWidths(page, 'p3-3b2b1-stocktake-preview');
    const posted = page.waitForResponse((r) => r.url().endsWith(`/stocktakes/${take.id}/post`));
    await drawer.getByRole('button', { name: '人工确认并更新库存', exact: true }).click();
    expect((await posted).status()).toBe(200);
  await expect(page.getByText('已记入库存', { exact: true })).toBeVisible();
    expect(await bucketPieces(db, seeded.product.name)).toEqual([1, 4]);
    const after = await aggregateSnapshot(db);
    expect(Number(after?.stockRows)).toBe(Number(before?.stockRows));
    expect(String(after?.packages)).toBe(String(before?.packages));
    expect(String(after?.tonnes)).toBe(String(before?.tonnes));
    expect(Number(after?.aggregateJournals)).toBe(Number(before?.aggregateJournals));
    expect(String(after?.aggregateDelta)).toBe(String(before?.aggregateDelta));

    // 列表分层：层标签与层筛选同时生效。
    await page.goto(`/stocktakes?keyword=${take.number}`);
    await expect(page.getByRole('link', { name: take.number, exact: true })).toBeVisible();
    const listRow = page.getByRole('row').filter({ hasText: take.number });
    await expect(listRow).toContainText(stocktakeCopy.layerBucket);
    await expect(listRow).toContainText('2 / 2 桶');
    await page.getByLabel(stocktakeCopy.layer, { exact: true }).click();
    await page.getByTitle(stocktakeCopy.layerBucket, { exact: true }).click();
    await page.getByRole('button', { name: /查\s*询/ }).click();
    await expect(page).toHaveURL(/inventoryLayer=bucket/);
    await expect(page.getByRole('link', { name: take.number, exact: true })).toBeVisible();
    await screenshotWidths(page, 'p3-3b2b1-stocktake-list');

    // 作废：保留记录、不改库存、释放窗口。
    const voidTake = await createBucketTake(page, seeded.warehouse.code);
    await page.goto(`/stocktakes/${voidTake.id}`);
    await page.getByRole('button', { name: '作废盘点', exact: true }).click();
    await page.getByLabel('作废原因', { exact: true }).fill('桶层盘点验收作废，保留现场记录');
    await page.getByRole('button', { name: '确认作废盘点', exact: true }).click();
    await expect(page.getByText('已作废', { exact: true })).toBeVisible();
    expect(await bucketPieces(db, seeded.product.name)).toEqual([1, 4]);

    console.log(
      'P3_3B2B1_STOCKTAKE_BUCKET',
      JSON.stringify({ buckets: 2, piecesDelta: 1, weightDeltaGrams: 305000, aggregateUnchanged: true }),
    );
  } finally {
    await db.close();
  }
});

test('P3-3b2b1 桶层空范围：无实桶显示中文提示且不建单', async ({ page }) => {
  test.setTimeout(120000);
  await openApp(page);
  const suffix = randomUUID().slice(0, 8);
  const warehouse = await createWarehouse(page, `空桶仓-${suffix}`);
  await page.goto('/stocktakes/new');
  await page.getByLabel('盘点仓库', { exact: true }).fill(warehouse.code);
  await masterOption(page, warehouse.name, warehouse.code).click();
  await page.getByLabel(stocktakeCopy.layer, { exact: true }).click();
  await page.getByTitle(stocktakeCopy.layerBucket, { exact: true }).click();
    await page.getByRole('button', { name: '核对并开始盘点', exact: true }).click();
    const emptyConfirm = page.getByRole('dialog').filter({ hasText: '确认盘点范围' });
    await expect(emptyConfirm).toBeVisible();
    const creation = page.waitForResponse((r) => r.url().endsWith('/stocktakes') && r.request().method() === 'POST');
    await emptyConfirm.getByRole('button', { name: '开始盘点', exact: true }).click();
    expect((await creation).status()).toBe(422);
  // R1/F25·F26：EMPTY_BUCKET_STOCKTAKE 按稳定码统一为“按件重登记的库存”业务说明 + 改选仓库/商品或按包吨盘点的指引。
  // 页内错误条与全局通知同源同句（两处均保留）；限定到页内 Alert，避免 strict mode 同时命中通知正文。
  const emptyAlert = page.locator('.ant-alert').filter({ hasText: '所选范围没有按件重登记的库存' });
  await expect(emptyAlert).toBeVisible();
  await expect(emptyAlert).toContainText('这里没有按件重记录的库存。请核对仓库和商品，或改选按包和吨盘点。');
  await expect(page).toHaveURL('/stocktakes/new');
  await screenshotWidths(page, 'p3-3b2b1-stocktake-empty');
});

test('P19 桶层连续录入跨页：21 桶第 1 页末桶保存→第 2 页未盘桶自动定位', async ({ page }) => {
  test.setTimeout(240000);
  const db = e2eDatabase();
  let takeId: string | undefined;
  const startedAt = Date.now();
  let bodyMs = 0;
  let cleanupMs = 0;
  try {
    await openApp(page);
    const suffix = randomUUID().slice(0, 8);
    const warehouse = await createWarehouse(page, `桶连续仓-${suffix}`);
    const product = await createProduct(page, `桶连续商品-${suffix}`);
    const pieces = Array.from({ length: 21 }, (_, index) => 300_000 + index * 1_000);
    const weightGrams = pieces.reduce((sum, value) => sum + value, 0);
    const created = await post(page, '/inbound', {
      warehouseCode: warehouse.code,
      supplierCode: 'DEMO-SUPPLIER',
      lines: [
        {
          productCode: product.id,
          packages: 21,
          weightGrams,
          measureMode: 'piece_weight',
          pieceWeightsGrams: pieces,
        },
      ],
    });
    expect(created.status()).toBe(200);
    const receiptId = (await created.json()).data.id as string;
    expect((await post(page, `/inbound/${receiptId}/confirm`, {})).status()).toBe(200);
    const takeResponse = await post(page, '/stocktakes', {
      warehouseCode: warehouse.code,
      inventoryLayer: 'bucket',
    });
    expect(takeResponse.status()).toBe(200);
    const take = publicStocktakeSchema.parse((await takeResponse.json()).data);
    takeId = take.id;
    const lineResponse = await page.request.get(`/api/v1/stocktakes/${take.id}/lines?page=1&pageSize=200`);
    const lines = (await lineResponse.json()).data.items as Array<{
      productCode: string;
      bucket: {
        ownerCode: string;
        batchId: string | null;
        grade: string | null;
        pieceWeightGrams: number;
      };
    }>;
    expect(lines).toHaveLength(21);
    // 前置：只录前 19 桶；第 1 页末桶（319.0 kg）与第 2 页的 320.0 kg 留作未盘。
    for (const line of lines.slice(0, 19)) {
      const response = await page.request.put(`/api/v1/stocktakes/${take.id}/bucket-lines`, {
        headers: { Origin: E2E_WEB_ORIGIN, 'Idempotency-Key': randomUUID() },
        data: {
          ownerCode: line.bucket.ownerCode,
          productCode: line.productCode,
          batchId: line.bucket.batchId,
          grade: line.bucket.grade,
          pieceWeightGrams: line.bucket.pieceWeightGrams,
          pieces: 1,
          expectedRevision: 0,
        },
      });
      expect(response.status()).toBe(200);
    }
    await page.goto(`/stocktakes/${take.id}`);
    await expect(page.getByTestId('stocktake-lines')).toBeVisible();
    const rows = page.locator('tbody tr[data-row-key]');
    await expect(rows).toHaveCount(20);
    await expect(page.getByTestId('stocktake-kpi-progress')).toContainText('19 / 21');
    const lastPage1 = rows.filter({ hasText: '319.0 kg' });
    await expect(lastPage1).toHaveCount(1);
    await lastPage1.getByRole('button', { name: '录入', exact: true }).click();
    const drawer = page.locator('.ant-drawer').filter({ hasText: '本次清点的货物（不可修改）' });
    await expect(drawer).toContainText('319.0 kg');
    await drawer.getByLabel('实盘件数', { exact: true }).fill('1');
    await drawer.getByRole('button', { name: '保存并录下一行', exact: true }).click();
    // 第 2 页的未盘桶（320.0 kg）应自动定位并打开录入抽屉。
    await expect(drawer).toContainText('320.0 kg');
    await expect(page.getByTestId('stocktake-line-filter')).toContainText('未盘');
    await expect(page.locator('.ant-pagination-item-active')).toHaveText('1');
    await expect(rows).toHaveCount(1);
    await expect(rows.first()).toContainText('320.0 kg');
    await expect(page.getByText('已没有未盘行', { exact: false })).toHaveCount(0);
    bodyMs = Date.now() - startedAt;
  } finally {
    const cleanupStartedAt = Date.now();
    if (takeId) {
      try {
        const detailResponse = await page.request.get(`/api/v1/stocktakes/${takeId}`, { timeout: 20_000 });
        if (detailResponse.ok()) {
          const detail = (await detailResponse.json()).data as { status: string; revision: number };
          if (detail.status === 'counting')
            await post(page, `/stocktakes/${takeId}/void`, {
              expectedRevision: detail.revision,
              reason: 'P19 桶层连续录入用例收尾',
            }).catch(() => {});
        }
      } catch (error) {
        // 清理失败不覆盖主断言结论；用例使用唯一仓库，临时库随本轮回收。
        console.warn('P19 桶层连续录入用例清理失败', error instanceof Error ? error.message : error);
      }
    }
    await db.close();
    cleanupMs = Date.now() - cleanupStartedAt;
    console.log('P19_BUCKET_CROSS_PAGE', JSON.stringify({ bodyMs, cleanupMs }));
  }
});

test('P3-3b2b1 库存页桶级调整：管理员调件数、版本过期保留输入并刷新', async ({ page }) => {
  test.setTimeout(180000);
  const db = e2eDatabase();
  try {
    const suffix = randomUUID().slice(0, 8);
    await openApp(page);
    const seeded = await seedBuckets(page, suffix);
    await page.goto(`/stock/query?layer=bucket&product=${encodeURIComponent(seeded.product.name)}`);
    await expect(page.getByTestId('stock-bucket-table')).toBeVisible();
    const row = page.getByTestId('stock-bucket-table').locator('tbody tr[data-row-key]').filter({ hasText: '300.0 kg' });
    await expect(row.getByTestId('stock-bucket-pieces')).toHaveText('2');
    const aggregateBefore = await aggregateSnapshot(db);
    await row.getByRole('button', { name: '调整件数', exact: true }).click();
    let drawer = page.getByRole('dialog').filter({ hasText: '调整库存件数' });
    await expect(drawer).toContainText(seeded.product.name);
    await expect(drawer.getByTestId('bucket-adjust-before')).toHaveText('2');
    await drawer.getByLabel('件数调整量', { exact: true }).fill('-1');
    await drawer.getByLabel('调整原因', { exact: true }).fill('实物核对后减少一件');
    await expect(drawer.getByTestId('bucket-adjust-after')).toContainText('1 件');
    await screenshotWidths(page, 'p3-3b2b1-bucket-adjust');
    await drawer.getByRole('button', { name: '确认调整件数', exact: true }).click();
    let confirm = page.getByRole('dialog').filter({ hasText: '确认调整这项库存的件数' });
    await confirm.getByRole('button', { name: '确认调整', exact: true }).click();
    await expect(drawer).toHaveCount(0);
    await expect(row.getByTestId('stock-bucket-pieces')).toHaveText('1');
    expect(await bucketPieces(db, seeded.product.name)).toEqual([1, 2]);
    const afterFirst = await aggregateSnapshot(db);
    expect(Number(afterFirst?.aggregateJournals)).toBe(Number(aggregateBefore?.aggregateJournals));
    expect(String(afterFirst?.aggregateDelta)).toBe(String(aggregateBefore?.aggregateDelta));

    // 版本过期：输入保留，可刷新当前件数后用新版本重试。
    await row.getByRole('button', { name: '调整件数', exact: true }).click();
    drawer = page.getByRole('dialog');
    await drawer.getByLabel('件数调整量', { exact: true }).fill('-1');
    await drawer.getByLabel('调整原因', { exact: true }).fill('再次核对');
    await db.run(
      `UPDATE stock_buckets b JOIN master_products p ON p.id=b.product_id
       SET b.pieces=5 WHERE p.name=? AND b.piece_weight_grams=300000 AND b.is_shadow=0`,
      [seeded.product.name],
    );
    await drawer.getByRole('button', { name: '确认调整件数', exact: true }).click();
    confirm = page.getByRole('dialog').filter({ hasText: '确认调整这项库存的件数' });
    await confirm.getByRole('button', { name: '确认调整', exact: true }).click();
    // 409 时确认弹窗保持打开；先取消弹窗，再核对抽屉里的错误与保留输入。
    await confirm.getByRole('button', { name: /^取\s*消$/ }).click();
    await expect(confirm).toHaveCount(0);
  // R1/F25·F26：统一错误条同时展示标题“库存件数已变化”与原因“当前件数已变化…”；分别精确断言，保留原有提示强度。
  await expect(drawer.getByText('库存件数已变化', { exact: true })).toBeVisible();
    await expect(
      drawer.getByText('当前件数已变化，本次调整未执行；原有输入已保留。请刷新当前件数后核对。', { exact: true }),
    ).toBeVisible();
    await expect(drawer.getByLabel('件数调整量', { exact: true })).toHaveValue('-1');
    await drawer.getByRole('button', { name: '刷新当前件数', exact: true }).click();
    await expect(drawer.getByTestId('bucket-adjust-before')).toHaveText('5');
    await drawer.getByRole('button', { name: '确认调整件数', exact: true }).click();
    confirm = page.getByRole('dialog').filter({ hasText: '确认调整这项库存的件数' });
    await confirm.getByRole('button', { name: '确认调整', exact: true }).click();
    await expect(drawer).toHaveCount(0);
    expect(await bucketPieces(db, seeded.product.name)).toEqual([4, 2]);
    const journals = await db.all(
      `SELECT j.inventory_layer,j.pieces_delta,j.packages_delta FROM stock_journal j
       JOIN master_products p ON p.id=j.product_id
       JOIN inventory_operations o ON o.id=j.operation_id
       WHERE p.name=? AND o.operation_type='stock.adjust' ORDER BY j.id`,
      [seeded.product.name],
    );
    expect(journals).toHaveLength(2);
    for (const journal of journals) {
      expect(String(journal.inventory_layer)).toBe('bucket');
      expect(String(journal.packages_delta)).toBe('0');
    }
    console.log('P3_3B2B1_BUCKET_ADJUST', JSON.stringify({ pieces: [4, 2], staleRefresh: true, aggregateWrites: 0 }));
  } finally {
    await db.close();
  }
});
