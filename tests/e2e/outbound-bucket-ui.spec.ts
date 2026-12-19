import { randomUUID } from 'node:crypto';
import { expect, type Page } from '@playwright/test';
import { detailSchema, outboundBucketOptionsSchema, shipmentListSchema, type Detail } from '@wms/contracts';
import { test } from './list-test';
import { confirmReceipt, e2eDatabase, post, screenshotWidths } from './inventory-helpers';
import { openDetailMore } from './shipment-ui-helpers';
import { insertStockCell } from '../../scripts/stock-fixture';

interface Seed {
  product: { id: string; name: string };
  batch: { id: string; batchNo: string };
  warehouse: { code: string; name: string };
  grade: string;
}

async function openApp(page: Page) {
  // 先打开工作台，等 Umi 编译完成并挂上 /api 代理再走接口，避免首个请求被 SPA 回退成 HTML。
  await page.goto('/');
  await expect(page.getByRole('heading', { name: '工作台', exact: true })).toBeVisible({ timeout: 120000 });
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

async function createBatch(page: Page, productId: string, batchNo: string) {
  const response = await post(page, '/master/batches', {
    ownerCode: 'DEMO-SUPPLIER',
    productId,
    batchNo,
  });
  expect(response.status()).toBe(200);
  return (await response.json()).data as { id: string; batchNo: string };
}

async function createWarehouse(page: Page, name: string) {
  const response = await post(page, '/master/warehouses', { name });
  expect(response.status()).toBe(200);
  return (await response.json()).data as { code: string; name: string };
}

/** 按件重入库并确认：按完全相等的单件重量归组写入实桶（305.5×2、306×1 之类）。 */
async function seedBuckets(page: Page, weights: number[], grade = '优等品'): Promise<Seed> {
  const suffix = randomUUID().slice(0, 8);
  const product = await createProduct(page, `出库扣桶-${suffix}`);
  const batch = await createBatch(page, product.id, `C-${suffix}`);
  // 独立仓库：避免件重桶触发其他用例（如 DEMO-WH 盘点守卫）的共享数据污染。
  const warehouse = await createWarehouse(page, `扣桶仓-${suffix}`);
  const created = await post(page, '/inbound', {
    warehouseCode: warehouse.code,
    supplierCode: 'DEMO-SUPPLIER',
    lines: [
      {
        productCode: product.id,
        packages: weights.length,
        weightGrams: weights.reduce((sum, grams) => sum + grams, 0),
        measureMode: 'piece_weight',
        batchId: batch.id,
        grade,
        pieceWeightsGrams: weights,
      },
    ],
  });
  expect(created.status()).toBe(200);
  const receiptId = (await created.json()).data.id as string;
  const confirmed = page.waitForResponse(
    (response) =>
      response.request().method() === 'POST' &&
      new URL(response.url()).pathname === `/api/v1/inbound/${receiptId}/confirm`,
  );
  await confirmReceipt(page, receiptId);
  expect((await confirmed).ok()).toBe(true);
  return { product, batch, warehouse, grade };
}

async function createPieceOrder(page: Page, seed: Seed, planned: number[]): Promise<Detail> {
  const response = await post(page, '/outbound', {
    warehouseCode: seed.warehouse.code,
    customerCode: 'DEMO-CUST-1',
    vehicleNo: '苏F80807',
    lines: [
      {
        productCode: seed.product.id,
        plannedPackages: planned.length,
        plannedWeightGrams: planned.reduce((sum, grams) => sum + grams, 0),
        measureMode: 'piece_weight',
        batchId: seed.batch.id,
        grade: seed.grade,
      },
    ],
  });
  expect(response.status()).toBe(200);
  return detailSchema.parse((await response.json()).data);
}

async function enterShipment(page: Page) {
  await page.getByRole('button', { name: /^(开始本次发货|本次发货|继续发货)$/ }).click();
  await expect(page.getByTestId('bucket-options-table').first()).toBeVisible();
}

async function fillBucket(page: Page, index: number, kilograms: string, pieces: number) {
  // P13-WX F-11a：可访问名称在“本次件数 行序 件重”后追加实际桶自身的批号/等级以区分同重桶；
  // 仍按前缀定位该行该件重的桶输入，既有填写策略不变。
  const name = new RegExp(`^本次件数 ${index} ${kilograms.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?: |$)`);
  await page.getByRole('spinbutton', { name }).fill(String(pieces));
}

async function confirmShipment(page: Page) {
  await page.getByRole('button', { name: '确认本次发货', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: '确认发货', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
}

async function shipmentRecords(page: Page, id: string) {
  const response = await page.request.get(`/api/v1/outbound/${id}/shipments`);
  expect(response.status()).toBe(200);
  return shipmentListSchema.parse((await response.json()).data);
}

test('P3-3b2a 出库确认按件重桶选件数实发，发货记录带桶明细，撤销回原桶键', async ({ page }) => {
  test.setTimeout(180000);
  await openApp(page);
  const seed = await seedBuckets(page, [305500, 305500, 306000]);
  const order = await createPieceOrder(page, seed, [305500, 306000]);
  const db = e2eDatabase();
  try {
    await page.goto(`/outbound/${order.id}`);
    await enterShipment(page);
    // 按件重行展开可选桶：型号/批号/等级/具体件重/可用件数，逐一填写本次件数。
    const picker = page.getByTestId(`bucket-picker-${order.lines[0]!.id}`);
    await expect(picker).toContainText('305.5');
    await expect(picker).toContainText('306');
    await expect(picker).toContainText(seed.batch.batchNo);
    await expect(picker).toContainText('可用件数');
    await fillBucket(page, 1, '305.5', 1);
    await fillBucket(page, 1, '306', 1);
    await expect(page.getByTestId('actual-lines')).toContainText('2 包 / 0.6115 吨');
    await expect(page.getByTestId('actual-lines')).toContainText('0 包');
    await screenshotWidths(page, 'p3-3b2a-bucket-entry');
    await page.getByRole('button', { name: '确认本次发货', exact: true }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toContainText('本次：1 行实发，共 2 包 / 0.6115 吨');
    await expect(dialog.getByTestId('confirm-bucket-lines')).toContainText('305.5 kg × 1 件');
    await expect(dialog.getByTestId('confirm-bucket-lines')).toContainText('306 kg × 1 件');
    for (const width of [1440, 1280]) {
      await page.setViewportSize({ width, height: 960 });
      await page.screenshot({ path: `.local/evidence/p3-3b2a-bucket-confirm-${width}.png`, animations: 'disabled' });
    }
    await dialog.getByRole('button', { name: '确认发货', exact: true }).click();
    await expect(dialog).toHaveCount(0);

    const records = await shipmentRecords(page, order.id);
    expect(records.items).toHaveLength(1);
    const line = records.items[0]!.lines[0]!;
    expect(line.measureMode).toBe('piece_weight');
    expect(line.buckets.map((bucket) => [bucket.pieceWeightGrams, bucket.pieces])).toEqual([
      [305500, 1],
      [306000, 1],
    ]);
    expect([line.packages, line.weightGrams, line.effectivePackages]).toEqual([2, 611500, 2]);
    const remaining = (
      await db.all(
        `SELECT piece_weight_grams AS grams,pieces FROM stock_buckets WHERE product_id=? AND is_shadow=0 ORDER BY piece_weight_grams`,
        [seed.product.id],
      )
    ).map((row) => [Number(row.grams), Number(row.pieces)]);
    expect(remaining).toEqual([
      [305500, 1],
      [306000, 0],
    ]);
    // 发货记录展示桶明细（件重桶摘要 + 逐桶本次/有效件数）。
    await page
      .getByTestId('shipment-records')
      .locator('tbody tr[data-row-key] .ant-table-row-expand-icon')
      .first()
      .click();
    await expect(page.getByTestId('shipment-records')).toContainText('件重桶：305.5 kg × 1 件、306 kg × 1 件');
    await expect(page.getByTestId('shipment-bucket-table')).toContainText('305.5 kg');
    await screenshotWidths(page, 'p3-3b2a-bucket-record');

    // 撤销：分层预览按原桶键反向（件重桶行不显示成 0 包 0 吨）。
    await openDetailMore(page);
    await page.getByRole('button', { name: '核对撤销误确认' }).click();
    const drawer = page.getByRole('dialog', { name: /撤销误确认/ });
    await expect(drawer).toContainText('件重桶 · 305.5 kg');
    await expect(drawer).toContainText('件重桶 · 306 kg');
    await expect(drawer).toContainText(`批号 ${seed.batch.batchNo}`);
    await expect(drawer).toContainText('+1 件');
    await drawer.getByLabel('误确认原因', { exact: true }).fill('件重桶确认复核：撤销后回原桶键');
    await screenshotWidths(page, 'p3-3b2a-bucket-reverse-preview');
    const reversed = page.waitForResponse(
      (response) =>
        response.request().method() === 'POST' &&
        new URL(response.url()).pathname === `/api/v1/outbound/${order.id}/reverse`,
    );
    await drawer.getByRole('button', { name: /确认撤销入账$/ }).click();
    expect((await reversed).status()).toBe(200);
    const restored = (
      await db.all(
        `SELECT piece_weight_grams AS grams,pieces FROM stock_buckets WHERE product_id=? AND is_shadow=0 ORDER BY piece_weight_grams`,
        [seed.product.id],
      )
    ).map((row) => [Number(row.grams), Number(row.pieces)]);
    expect(restored).toEqual([
      [305500, 2],
      [306000, 1],
    ]);
    const net = await db.all(
      `SELECT piece_weight_grams AS grams,SUM(pieces_delta) AS delta FROM stock_journal
       WHERE product_id=? AND inventory_layer='bucket' AND order_id=? GROUP BY piece_weight_grams ORDER BY piece_weight_grams`,
      [seed.product.id, order.id],
    );
    expect(net.map((row) => [Number(row.grams), Number(row.delta)])).toEqual([
      [305500, 0],
      [306000, 0],
    ]);
    console.log(
      'P3_3B2A_BUCKET_WEB',
      JSON.stringify({ confirmed: '2/0.6115t', buckets: '305.5+306', restored: '305.5=2,306=1', netDelta: 0 }),
    );
  } finally {
    await db.close();
  }
});

test('P3-3b2a 混合层出库单：件重行走桶、包/吨行仍走聚合层', async ({ page }) => {
  test.setTimeout(180000);
  await openApp(page);
  const seed = await seedBuckets(page, [305500]);
  const suffix = randomUUID().slice(0, 8);
  const aggregate = await createProduct(page, `混合层聚合-${suffix}`);
  const db = e2eDatabase();
  try {
    await insertStockCell(db, {
      warehouseCode: seed.warehouse.code,
      ownerCode: 'DEMO-SUPPLIER',
      productCode: aggregate.id,
      packages: 20,
      tonnes: '6.0000',
    });
    const created = await post(page, '/outbound', {
      warehouseCode: seed.warehouse.code,
      customerCode: 'DEMO-CUST-1',
      vehicleNo: '苏F80807',
      lines: [
        {
          productCode: seed.product.id,
          plannedPackages: 1,
          plannedWeightGrams: 305500,
          measureMode: 'piece_weight',
          batchId: seed.batch.id,
          grade: seed.grade,
        },
        { productCode: aggregate.id, plannedPackages: 2, plannedWeightGrams: 600000 },
      ],
    });
    expect(created.status()).toBe(200);
    const order = detailSchema.parse((await created.json()).data);
    await page.goto(`/outbound/${order.id}`);
    await enterShipment(page);
    // 只有件重行展开桶选择；包/吨行仍是包数与吨数输入。
    await expect(page.getByTestId('bucket-options-table')).toHaveCount(1);
    await fillBucket(page, 1, '305.5', 1);
    await page.getByRole('spinbutton', { name: '本次实发包数 2', exact: true }).fill('2');
    await page.getByRole('spinbutton', { name: '本次实发吨数 2', exact: true }).fill('0.6');
    await expect(page.getByTestId('shipment-review-bar')).toContainText('本次：2 行实发，共 3 包 / 0.9055 吨');
    await screenshotWidths(page, 'p3-3b2a-bucket-mixed');
    await confirmShipment(page);

    const records = await shipmentRecords(page, order.id);
    expect(records.items[0]!.lines.map((line) => [line.measureMode, line.buckets.length])).toEqual([
      ['piece_weight', 1],
      ['package_tonne', 0],
    ]);
    const layers = await db.all(
      `SELECT inventory_layer AS layer,COUNT(*) AS count FROM stock_journal WHERE order_id=? GROUP BY inventory_layer`,
      [order.id],
    );
    expect(Object.fromEntries(layers.map((row) => [row.layer, Number(row.count)]))).toEqual({
      bucket: 1,
      aggregate: 1,
    });
    // 件重行只扣桶、不写聚合 stock；包/吨行只扣聚合层。
    expect(
      Number((await db.get(`SELECT COUNT(*) AS count FROM stock_aggregate WHERE product_code=?`, [seed.product.id])).count),
    ).toBe(0);
    expect(
      Number((await db.get(`SELECT pieces FROM stock_buckets WHERE product_id=?`, [seed.product.id])).pieces),
    ).toBe(0);
    const stockRow = await db.get(
      `SELECT packages,weight_tonnes FROM stock_aggregate WHERE warehouse_code=? AND owner_code='DEMO-SUPPLIER' AND product_code=?`,
      [seed.warehouse.code, aggregate.id],
    );
    expect([Number(stockRow!.packages), Number(stockRow!.weight_tonnes)]).toEqual([18, 5.4]);
    console.log(
      'P3_3B2A_BUCKET_MIXED_WEB',
      JSON.stringify({ layers: 'bucket:1,aggregate:1', bucketPieces: 0, aggregate: '18/5.4t' }),
    );
  } finally {
    await db.close();
  }
});

test('P3-3b2a 件重桶更正按原桶键回加件数，发货记录有效件数与可用量同步', async ({ page }) => {
  test.setTimeout(180000);
  await openApp(page);
  const seed = await seedBuckets(page, [305500, 305500, 305500, 306000]);
  const order = await createPieceOrder(page, seed, [305500, 305500, 306000]);
  const db = e2eDatabase();
  try {
    await page.goto(`/outbound/${order.id}`);
    await enterShipment(page);
    await fillBucket(page, 1, '305.5', 2);
    await fillBucket(page, 1, '306', 1);
    await confirmShipment(page);

    // 更正抽屉：件重行按原桶键填写更正后绝对件数，包数/吨数由桶件数汇总。
    await openDetailMore(page);
    await page.getByTestId('document-bottom-actions').getByRole('button', { name: '数量更正' }).click();
    const drawer = page.getByRole('dialog', { name: /数量更正/ });
    await expect(drawer.getByTestId('correction-buckets')).toContainText('305.5 kg');
    await expect(drawer.getByTestId('correction-buckets')).toContainText('306 kg');
    await drawer.getByLabel('305.5 千克 更正后件数').fill('1');
    await expect(drawer).toContainText('本次差额：-1 件 / -0.3055 吨');
    await expect(drawer).toContainText('更正后 2 件 / 0.6115 吨');
    await drawer.getByLabel('更正原因', { exact: true }).fill('件重桶更正：305.5 少发 1 件');
    await screenshotWidths(page, 'p3-3b2a-bucket-correction');
    await drawer.getByRole('button', { name: '核对并提交' }).click();
    const modal = page.getByRole('dialog').filter({ hasText: '确认提交数量更正？' });
    await expect(modal).toContainText('-1 件（1 件 = 1 包）');
    await modal.getByRole('button', { name: '确认更正并入账' }).click();
    await expect(drawer).toHaveCount(0);

    const records = await shipmentRecords(page, order.id);
    const line = records.items[0]!.lines[0]!;
    expect(line.buckets.map((bucket) => [bucket.pieceWeightGrams, bucket.pieces, bucket.effectivePieces])).toEqual([
      [305500, 2, 1],
      [306000, 1, 1],
    ]);
    expect(line.effectivePackages).toBe(2);
    const remaining = (
      await db.all(
        `SELECT piece_weight_grams AS grams,pieces FROM stock_buckets WHERE product_id=? AND is_shadow=0 ORDER BY piece_weight_grams`,
        [seed.product.id],
      )
    ).map((row) => [Number(row.grams), Number(row.pieces)]);
    expect(remaining).toEqual([
      [305500, 2],
      [306000, 0],
    ]);
    // 046 桶级更正证据：完整桶键 + 前后件数（聚合列不参与）。
    const evidence = await db.all(
      `SELECT b.piece_weight_grams AS grams,b.pieces_before AS beforePieces,b.pieces_after AS afterPieces,
        b.pieces_delta AS delta
       FROM document_correction_bucket_lines b
       JOIN document_corrections c ON c.id=b.correction_id WHERE c.outbound_order_id=?`,
      [order.id],
    );
    expect(
      evidence.map((row) => [Number(row.grams), Number(row.beforePieces), Number(row.afterPieces), Number(row.delta)]),
    ).toEqual([[305500, 2, 1, -1]]);
    const options = await page.request.get(`/api/v1/outbound/${order.id}/bucket-options`);
    expect(options.status()).toBe(200);
    const optionsBody = outboundBucketOptionsSchema.parse((await options.json()).data);
    expect(optionsBody.lines[0]!.buckets.map((bucket) => [bucket.pieceWeightGrams, bucket.pieces])).toEqual([
      [305500, 2],
    ]);
    console.log(
      'P3_3B2A_BUCKET_CORRECTION_WEB',
      JSON.stringify({ corrected: '305.5:2->1', effectivePieces: 2, available: '305.5=2', evidence: '046' }),
    );
  } finally {
    await db.close();
  }
});

test('P13-WX R3 更正页显示实际批号：同重同等级不同批可辨，只更正其中一桶回原桶、另一桶不变', async ({ page }) => {
  test.setTimeout(180000);
  await openApp(page);
  const suffix = randomUUID().slice(0, 8);
  const product = await createProduct(page, `同重双批-${suffix}`);
  const batchA = await createBatch(page, product.id, `双批-A-${suffix}`);
  const batchB = await createBatch(page, product.id, `双批-B-${suffix}`);
  const warehouse = await createWarehouse(page, `双批仓-${suffix}`);
  const grade = '优等品';
  const db = e2eDatabase();
  try {
    const inboundPiece = async (batchId: string, grams: number) => {
      const created = await post(page, '/inbound', {
        warehouseCode: warehouse.code,
        supplierCode: 'DEMO-SUPPLIER',
        lines: [
          {
            productCode: product.id,
            packages: 1,
            weightGrams: grams,
            measureMode: 'piece_weight',
            batchId,
            grade,
            pieceWeightsGrams: [grams],
          },
        ],
      });
      expect(created.status()).toBe(200);
      const receiptId = (await created.json()).data.id as string;
      const confirmed = page.waitForResponse(
        (response) =>
          response.request().method() === 'POST' &&
          new URL(response.url()).pathname === `/api/v1/inbound/${receiptId}/confirm`,
      );
      await confirmReceipt(page, receiptId);
      expect((await confirmed).ok()).toBe(true);
    };
    // 同商品、同件重 305.5kg、同等级、两个不同实际批号各 1 件。
    await inboundPiece(batchA.id, 305500);
    await inboundPiece(batchB.id, 305500);
    const created = await post(page, '/outbound', {
      warehouseCode: warehouse.code,
      customerCode: 'DEMO-CUST-1',
      vehicleNo: '苏F80807',
      lines: [
        {
          productCode: product.id,
          plannedPackages: 2,
          plannedWeightGrams: 611000,
          measureMode: 'piece_weight',
        },
      ],
    });
    expect(created.status()).toBe(200);
    const order = detailSchema.parse((await created.json()).data);
    await page.goto(`/outbound/${order.id}`);
    await enterShipment(page);
    // 两个同重同等级桶的本次件数输入按实际批号各填 1 件（可访问名称含实际批号，能区分同重桶）。
    await page.getByRole('spinbutton', { name: `本次件数 1 305.5 ${batchA.batchNo} ${grade}`, exact: true }).fill('1');
    await page.getByRole('spinbutton', { name: `本次件数 1 305.5 ${batchB.batchNo} ${grade}`, exact: true }).fill('1');
    await confirmShipment(page);

    // 打开更正抽屉：可见文本与可访问名称都必须显示实际批号（不是只显示「已分批」，更不是 UUID）。
    await openDetailMore(page);
    await page.getByTestId('document-bottom-actions').getByRole('button', { name: '数量更正' }).click();
    const drawer = page.getByRole('dialog', { name: /数量更正/ });
    const table = drawer.getByTestId('correction-buckets');
    await expect(table).toContainText('305.5 kg');
    await expect(table).toContainText(batchA.batchNo);
    await expect(table).toContainText(batchB.batchNo);
    await expect(table).not.toContainText(batchA.id);
    await expect(table).not.toContainText(batchB.id);
    await expect(table).not.toContainText('已分批');
    // 可访问名称同样按实际批号区分两个同重同等级桶。
    const inputA = drawer.getByLabel(`305.5 千克 更正后件数 ${batchA.batchNo} ${grade}`, { exact: true });
    const inputB = drawer.getByLabel(`305.5 千克 更正后件数 ${batchB.batchNo} ${grade}`, { exact: true });
    await expect(inputA).toBeVisible();
    await expect(inputB).toBeVisible();
    // 只更正批 A 这一桶为 0 件；批 B 保持 1 件。
    await inputA.fill('0');
    await expect(drawer).toContainText('本次差额：-1 件 / -0.3055 吨');
    await expect(drawer).toContainText('更正后 1 件 / 0.3055 吨');
    await drawer.getByLabel('更正原因', { exact: true }).fill('同重同等级双批：只更正批A这一桶');
    await drawer.getByRole('button', { name: '核对并提交' }).click();
    const modal = page.getByRole('dialog').filter({ hasText: '确认提交数量更正？' });
    await expect(modal).toContainText('-1 件（1 件 = 1 包）');
    await modal.getByRole('button', { name: '确认更正并入账' }).click();
    await expect(drawer).toHaveCount(0);

    // 更正摘要可见文本：展开「更正与业务日期」后，两桶实际批号可辨，仅批 A 有效件数变 0、批 B 仍 1。
    await page.locator('summary', { hasText: '更正与业务日期' }).first().click();
    const summary = page.getByTestId('correction-bucket-summary');
    await expect(summary).toContainText(`305.5 kg 0 件（${batchA.batchNo} · ${grade}）`);
    await expect(summary).toContainText(`305.5 kg 1 件（${batchB.batchNo} · ${grade}）`);
    await expect(summary).not.toContainText(batchA.id);
    await expect(summary).not.toContainText(batchB.id);

    // 接口/数据库：更正摘要桶带实际 batchNo；仅 A 桶有效值变化；更正流水与桶余额回原桶 A，B 不变。
    const detailRes = await page.request.get(`/api/v1/outbound/${order.id}`);
    expect(detailRes.status()).toBe(200);
    const refreshed = detailSchema.parse((await detailRes.json()).data);
    const summaryBuckets = refreshed.corrections!.lines[0]!.shipments![0]!.buckets;
    const byBatch = (batchId: string) => summaryBuckets.find((bucket) => bucket.batchId === batchId)!;
    expect([byBatch(batchA.id).batchNo, byBatch(batchA.id).effective.packages]).toEqual([batchA.batchNo, 0]);
    expect([byBatch(batchB.id).batchNo, byBatch(batchB.id).effective.packages]).toEqual([batchB.batchNo, 1]);
    const correctionIds = refreshed.corrections!.records.map((record) => record.id);
    const journal = await db.all(
      `SELECT batch_id AS batchId,pieces_delta AS delta FROM stock_journal
       WHERE inventory_layer='bucket' AND correction_id IN (${correctionIds.map(() => '?').join(',')})`,
      correctionIds,
    );
    expect(journal.map((row) => [String(row.batchId), Number(row.delta)])).toEqual([[batchA.id, 1]]);
    const balances = await db.all(
      `SELECT batch_id AS batchId,pieces FROM stock_buckets WHERE product_id=? AND is_shadow=0 ORDER BY batch_id`,
      [product.id],
    );
    expect(Object.fromEntries(balances.map((row) => [String(row.batchId), Number(row.pieces)]))).toEqual({
      [batchA.id]: 1,
      [batchB.id]: 0,
    });
    console.log(
      'P13_R3_CORRECTION_BATCH_VISIBLE',
      JSON.stringify({ batchA: '1->0', batchB: '1->1', journal: 'A:+1', balances: 'A=1,B=0' }),
    );
  } finally {
    await db.close();
  }
});

test('P3-3b2a 件重桶候选过期：确认 409 保留输入、零写入，刷新可用量后重核', async ({ page }) => {
  test.setTimeout(180000);
  await openApp(page);
  const seed = await seedBuckets(page, [305500, 306000]);
  const order = await createPieceOrder(page, seed, [305500, 306000]);
  const db = e2eDatabase();
  try {
    await page.goto(`/outbound/${order.id}`);
    await enterShipment(page);
    await fillBucket(page, 1, '305.5', 1);
    await fillBucket(page, 1, '306', 1);
    // 并发：打开确认区后另一个作业把 306 桶扣空，候选过期，确认时服务端加锁复核失败。
    await db.run(`UPDATE stock_buckets SET pieces=0 WHERE product_id=? AND piece_weight_grams=306000`, [
      seed.product.id,
    ]);
    await page.getByRole('button', { name: '确认本次发货', exact: true }).click();
    const dialog = page.getByRole('dialog');
    const response = page.waitForResponse(
      (item) =>
        item.request().method() === 'POST' && new URL(item.url()).pathname === `/api/v1/outbound/${order.id}/shipments`,
    );
    await dialog.getByRole('button', { name: '确认发货', exact: true }).click();
    expect((await response).status()).toBe(409);
    await expect(dialog).toContainText('本次发货未保存：可用件重桶或单据已变化，当前填写已保留');
    // 输入保留：306 的本次件数仍在，未生成发货记录。
    await expect(page.getByRole('spinbutton', { name: /^本次件数 1 306(?: |$)/ })).toHaveValue('1');
    expect((await shipmentRecords(page, order.id)).items).toHaveLength(0);
    const untouched = await db.get(
      `SELECT pieces FROM stock_buckets WHERE product_id=? AND piece_weight_grams=305500 AND is_shadow=0`,
      [seed.product.id],
    );
    expect(Number(untouched!.pieces)).toBe(1);
    await screenshotWidths(page, 'p3-3b2a-bucket-conflict');
    // 刷新可用量：已扣空的 306 桶不再作为候选，需重新核对。
    await dialog.getByRole('button', { name: '刷新可用量' }).click();
    await dialog.getByRole('button', { name: '返回核对' }).click();
    await expect(page.getByTestId('bucket-options-table')).not.toContainText('306 kg');
    await expect(page.getByTestId('bucket-options-table')).toContainText('305.5 kg');
    console.log('P3_3B2A_BUCKET_CONFLICT_WEB', JSON.stringify({ status: 409, inputKept: true, wrote: 0 }));
  } finally {
    await db.close();
  }
});
