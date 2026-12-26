import { randomUUID } from 'node:crypto';
import { expect, type Page } from '@playwright/test';
import { detailSchema, outboundBucketOptionsSchema, shipmentListSchema, type Detail } from '@wms/contracts';
import { test } from './list-test';
import { confirmReceipt, e2eDatabase, post, screenshotWidths } from './inventory-helpers';
import { openDetailMore } from './shipment-ui-helpers';
import { insertStockCell } from '../../scripts/stock-fixture';
import { cleanupTrackedR1Owned, r1Owned, trackR1Owned } from './r1-test-cleanup';

// R1 新增用例（D3/10k 确认/10k 更正/F08 仅桶重分配）自建数据 teardown：只清当前用例登记的 owned ids/codes。
test.afterEach(async () => {
  await cleanupTrackedR1Owned();
});

interface Seed {
  product: { id: string; name: string };
  batch: { id: string; batchNo: string };
  warehouse: { code: string; name: string };
  grade: string;
}

async function openApp(page: Page) {
  // 本 spec 每个用例都只操作自己创建的商品/仓库/单据：统一登记 owned 根，afterEach 只清这些自有数据
  // （既有 4 例与 R1 新 4 例都适用；不触碰共享 DEMO 夹具/其它测试数据）。
  if (!r1Owned()) trackR1Owned();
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
  const product = (await response.json()).data as { id: string; name: string };
  r1Owned()?.product(product.id);
  return product;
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
  const warehouse = (await response.json()).data as { code: string; name: string };
  r1Owned()?.warehouse(warehouse.code);
  return warehouse;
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
  r1Owned()?.receipt(receiptId);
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
  const order = detailSchema.parse((await response.json()).data);
  r1Owned()?.order(order.id);
  return order;
}

async function enterShipment(page: Page) {
  await page.getByRole('button', { name: /^(开始本次发货|本次发货|继续发货)$/ }).click();
  await expect(page.getByTestId('bucket-options-table').first()).toBeVisible();
}

/** R1-17：输入框可访问名带完整实际库存身份（本次件数 N 件重 批号 X 等级 Y），按前缀定位（同件重多批级时须按行区分）。 */
async function fillBucket(page: Page, index: number, kilograms: string, pieces: number) {
  const escape = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  await page
    .getByRole('spinbutton', { name: new RegExp(`^本次件数 ${index} ${escape(kilograms)} 批号 `) })
    .fill(String(pieces));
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
    await expect(page.getByTestId('shipment-records')).toContainText(
      `按件重实发明细：${seed.batch.batchNo} · ${seed.grade} · 305.5 kg × 1 件、${seed.batch.batchNo} · ${seed.grade} · 306 kg × 1 件`,
    );
    await expect(page.getByTestId('shipment-bucket-table')).toContainText('305.5 kg');
    await screenshotWidths(page, 'p3-3b2a-bucket-record');

    // 撤销：分层预览按原桶键反向（件重桶行不显示成 0 包 0 吨）。
    await openDetailMore(page);
    await page.getByRole('button', { name: '核对撤销误确认' }).click();
    const drawer = page.getByRole('dialog', { name: /撤销误确认/ });
    await expect(drawer).toContainText('按件重登记 · 305.5 kg');
    await expect(drawer).toContainText('按件重登记 · 306 kg');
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

test('P3-3b2a 混合层出库单：件重行走桶、包/吨行仍走按包数和吨数登记', async ({ page }) => {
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
    r1Owned()?.order(order.id);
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
    // 件重行只扣桶、不写聚合 stock；包/吨行只扣按包数和吨数登记。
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
      r1Owned()?.receipt(receiptId);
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
    r1Owned()?.order(order.id);
    await page.goto(`/outbound/${order.id}`);
    await enterShipment(page);
    // 两个同重同等级桶的本次件数输入按实际批号各填 1 件（可访问名称含实际批号，能区分同重桶）。
    await page.getByRole('spinbutton', { name: `本次件数 1 305.5 批号 ${batchA.batchNo} 等级 ${grade}`, exact: true }).fill('1');
    await page.getByRole('spinbutton', { name: `本次件数 1 305.5 批号 ${batchB.batchNo} 等级 ${grade}`, exact: true }).fill('1');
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
    const inputA = drawer.getByLabel(`305.5 千克 更正后件数（${batchA.batchNo} · ${grade}）`, { exact: true });
    const inputB = drawer.getByLabel(`305.5 千克 更正后件数（${batchB.batchNo} · ${grade}）`, { exact: true });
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
    await expect(summary).toContainText(`${batchA.batchNo} · ${grade} · 305.5 kg 0 件`);
    await expect(summary).toContainText(`${batchB.batchNo} · ${grade} · 305.5 kg 1 件`);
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
    // R1/F25·F26：按稳定业务码呈现真实原因（件重桶库存不足），不再统一说“未保存/单据已变化”；保留刷新可用量动作。
  await expect(dialog).toContainText('所选单件重量的库存不足');
    await expect(dialog).toContainText('本次操作未执行');
    await expect(dialog).not.toContainText('本次发货未保存');
    // 输入保留：306 的本次件数仍在，未生成发货记录。
    await expect(page.getByRole('spinbutton', { name: /^本次件数 1 306 批号 / })).toHaveValue('1');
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

test('R1-17/D3 跨批号跨等级实际桶：同件重不同批号/等级独立选择、提交 bucketGroups、逐桶扣减与更正', async ({ page }) => {
  test.setTimeout(240000);
  trackR1Owned();
  await openApp(page);
  const suffix = randomUUID().slice(0, 8);
  const product = await createProduct(page, `D3跨批级-${suffix}`);
  const batchA = await createBatch(page, product.id, `D3-A-${suffix}`);
  const batchB = await createBatch(page, product.id, `D3-B-${suffix}`);
  const warehouse = await createWarehouse(page, `D3跨批仓-${suffix}`);
  async function receive(batchId: string, grade: string, weights: number[]) {
    const created = await post(page, '/inbound', {
      warehouseCode: warehouse.code,
      supplierCode: 'DEMO-SUPPLIER',
      lines: [
        {
          productCode: product.id,
          packages: weights.length,
          weightGrams: weights.reduce((sum, grams) => sum + grams, 0),
          measureMode: 'piece_weight',
          batchId,
          grade,
          pieceWeightsGrams: weights,
        },
      ],
    });
    expect(created.status()).toBe(200);
    const receiptId = (await created.json()).data.id as string;
    r1Owned()?.receipt(receiptId);
    const confirmed = page.waitForResponse(
      (response) =>
        response.request().method() === 'POST' &&
        new URL(response.url()).pathname === `/api/v1/inbound/${receiptId}/confirm`,
    );
    await confirmReceipt(page, receiptId);
    expect((await confirmed).ok()).toBe(true);
  }
  // 两批两等级，且都含同件重 305.5kg：A/优等品 [305.5,305.5]；B/协议品 [305.5,306]。
  await receive(batchA.id, '优等品', [305500, 305500]);
  await receive(batchB.id, '协议品', [305500, 306000]);
  // 计划行不限制批号/等级（两维通配）：实际库存身份完全由所选实桶决定，不能由计划行推导。
  const created = await post(page, '/outbound', {
    warehouseCode: warehouse.code,
    customerCode: 'DEMO-CUST-1',
    vehicleNo: '苏F80807',
    lines: [
      {
        productCode: product.id,
        plannedPackages: 3,
        plannedWeightGrams: 305500 + 305500 + 306000,
        measureMode: 'piece_weight',
        batchId: null,
        grade: null,
      },
    ],
  });
  expect(created.status()).toBe(200);
  const order = detailSchema.parse((await created.json()).data);
  r1Owned()?.order(order.id);
  await page.goto(`/outbound/${order.id}`);
  await enterShipment(page);
  const picker = page.getByTestId(`bucket-picker-${order.lines[0]!.id}`);
  // 候选返回全部实际桶：3 行（两个 305.5kg 分属不同批号/等级 + 306kg），各自显示实际批号/等级。
  await expect(picker).toContainText(batchA.batchNo);
  await expect(picker).toContainText(batchB.batchNo);
  await expect(picker).toContainText('优等品');
  await expect(picker).toContainText('协议品');
  const optionRows = picker.locator('.ant-table-tbody tr[data-row-key]');
  await expect(optionRows).toHaveCount(3);
  const rowA = optionRows.filter({ hasText: batchA.batchNo }).filter({ hasText: '优等品' });
  const rowB305 = optionRows.filter({ hasText: batchB.batchNo }).filter({ hasText: '305.5 kg' });
  const rowB306 = optionRows.filter({ hasText: batchB.batchNo }).filter({ hasText: '306 kg' });
  await expect(rowA).toHaveCount(1);
  await expect(rowA).toContainText('305.5 kg');
  await expect(rowB305).toHaveCount(1);
  await expect(rowB306).toHaveCount(1);
  await rowA.getByRole('spinbutton').fill('1');
  await rowB305.getByRole('spinbutton').fill('1');
  await rowB306.getByRole('spinbutton').fill('1');
  await expect(page.getByTestId('actual-lines')).toContainText('3 包 / 0.9170 吨');
  let submitted: { lines: Array<Record<string, unknown>> } | null = null;
  await page.route('**/api/v1/outbound/*/shipments', async (route) => {
    if (route.request().method() !== 'POST') return route.continue();
    submitted = JSON.parse(route.request().postData() ?? '{}');
    return route.continue();
  });
  await page.getByRole('button', { name: '确认本次发货', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByTestId('confirm-bucket-lines')).toContainText(`${batchA.batchNo} · 优等品 · 305.5 kg × 1 件`);
  await expect(dialog.getByTestId('confirm-bucket-lines')).toContainText(`${batchB.batchNo} · 协议品 · 305.5 kg × 1 件`);
  await expect(dialog.getByTestId('confirm-bucket-lines')).toContainText(`${batchB.batchNo} · 协议品 · 306 kg × 1 件`);
  await dialog.getByRole('button', { name: '确认发货', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  expect(submitted).toBeTruthy();
  const sentLine = (submitted as unknown as { lines: Array<Record<string, unknown>> }).lines[0]!;
  // Web 只发 bucketGroups：每桶带实际 batchId/grade；同批同级的 305.5 与 306 合并一个组；不发旧 buckets。
  // 组顺序随服务端实桶候选顺序（服务端规范化不依赖顺序）；内容按实际身份与件重逐一核对。
  const normalizeGroups = (groups: unknown) =>
    [...(groups as Array<{ batchId: string | null; grade: string | null; amounts: number[][] }>)]
      .map((group) => ({
        batchId: group.batchId,
        grade: group.grade,
        amounts: [...group.amounts].sort((left, right) => left[0]! - right[0]!),
      }))
      .sort((left, right) => `${left.batchId}:${left.grade}`.localeCompare(`${right.batchId}:${right.grade}`));
  expect(sentLine.buckets).toBeUndefined();
  expect(normalizeGroups(sentLine.bucketGroups)).toEqual(
    normalizeGroups([
      { batchId: batchA.id, grade: '优等品', amounts: [[305500, 1]] },
      { batchId: batchB.id, grade: '协议品', amounts: [[305500, 1], [306000, 1]] },
    ]),
  );
  const db = e2eDatabase();
  const remainingSql = `SELECT batch_id AS batchId, grade, piece_weight_grams AS grams, pieces FROM stock_buckets
    WHERE product_id=? AND is_shadow=0 ORDER BY batch_id, grade, piece_weight_grams`;
  const remainingOf = async () =>
    (await db.all(remainingSql, [product.id])).map((row) => [
      String(row.batchId),
      String(row.grade),
      Number(row.grams),
      Number(row.pieces),
    ]);
  // 批号 id 为随机 UUID，数据库按 batch_id 排序不保证 A/B 顺序；按身份字符串集合比较（不依赖行顺序）。
  const expectBucketRows = (actual: unknown[][], expected: unknown[][]) => {
    const key = (row: unknown[]) => row.map((value) => String(value)).join('|');
    expect(actual.map(key).sort()).toEqual(expected.map(key).sort());
  };
  try {
    // 逐实际桶独立扣减：A/优等品/305.5 剩 1；B/协议品/305.5 与 306 各剩 0。
    expectBucketRows(await remainingOf(), [
      [batchA.id, '优等品', 305500, 1],
      [batchB.id, '协议品', 305500, 0],
      [batchB.id, '协议品', 306000, 0],
    ]);
    const recs = await shipmentRecords(page, order.id);
    const recordRowKey = (row: Array<string | number | null>) => row.map((value) => String(value)).join('|');
    expect(
      recs.items[0]!.lines[0]!.buckets
        .map((b) => [b.batchNo, b.grade, b.pieceWeightGrams, b.pieces] as Array<string | number | null>)
        .map(recordRowKey)
        .sort(),
    ).toEqual(
      [
        [batchA.batchNo, '优等品', 305500, 1],
        [batchB.batchNo, '协议品', 305500, 1],
        [batchB.batchNo, '协议品', 306000, 1],
      ]
        .map((row) => recordRowKey(row as Array<string | number | null>))
        .sort(),
    );
  } finally {
    await db.close();
  }

  // 更正：按原确认实际桶完整身份逐桶展示（含同件重不同批/级），独立填写；提交全量绝对件数 bucketGroups（含 0）。
  await openDetailMore(page);
  await page.getByTestId('document-bottom-actions').getByRole('button', { name: '数量更正' }).click();
  const drawer = page.getByRole('dialog', { name: /数量更正/ });
  const correctionTable = drawer.getByTestId('correction-buckets');
  await expect(correctionTable).toContainText(batchA.batchNo);
  await expect(correctionTable).toContainText(batchB.batchNo);
  await expect(correctionTable).toContainText('优等品');
  await expect(correctionTable).toContainText('协议品');
  const correctionRows = correctionTable.locator('tbody tr[data-row-key]');
  await expect(correctionRows).toHaveCount(3);
  const cRowA = correctionRows.filter({ hasText: batchA.batchNo }).filter({ hasText: '优等品' });
  await expect(cRowA).toContainText('305.5 kg');
  await expect(correctionRows.filter({ hasText: batchB.batchNo }).filter({ hasText: '305.5 kg' })).toHaveCount(1);
  await expect(correctionRows.filter({ hasText: batchB.batchNo }).filter({ hasText: '306 kg' })).toHaveCount(1);
  // 只把 A/优等品/305.5 改为 0（B 的同件重桶不跟随变化）。
  await cRowA.getByRole('spinbutton').fill('0');
  await expect(drawer).toContainText('本次差额：-1 件 / -0.3055 吨');
  await drawer.getByLabel('更正原因', { exact: true }).fill('D3 同件重不同批号/等级独立更正');
  let correctionSubmitted: { lines: Array<Record<string, unknown>> } | null = null;
  await page.route('**/api/v1/outbound/*/corrections', async (route) => {
    if (route.request().method() !== 'POST') return route.continue();
    correctionSubmitted = JSON.parse(route.request().postData() ?? '{}');
    return route.continue();
  });
  await drawer.getByRole('button', { name: '核对并提交' }).click();
  const modal = page.getByRole('dialog').filter({ hasText: '确认提交数量更正？' });
  await modal.getByRole('button', { name: '确认更正并入账' }).click();
  await expect(drawer).toHaveCount(0);
  expect(correctionSubmitted).toBeTruthy();
  const correctionLine = (correctionSubmitted as unknown as { lines: Array<Record<string, unknown>> }).lines[0]!;
  expect(correctionLine.buckets).toBeUndefined();
  expect(normalizeGroups(correctionLine.bucketGroups)).toEqual(
    normalizeGroups([
      { batchId: batchA.id, grade: '优等品', amounts: [[305500, 0]] },
      { batchId: batchB.id, grade: '协议品', amounts: [[305500, 1], [306000, 1]] },
    ]),
  );
  const verify = e2eDatabase();
  try {
    // 更正把 A/优等品/305.5 已发的 1 件按原桶键回加（1→2）；B/协议品的两个桶不受影响（仍 0）。
    const rows = (
      await verify.all(remainingSql, [product.id])
    ).map((row) => [String(row.batchId), String(row.grade), Number(row.grams), Number(row.pieces)]);
    expectBucketRows(rows, [
      [batchA.id, '优等品', 305500, 2],
      [batchB.id, '协议品', 305500, 0],
      [batchB.id, '协议品', 306000, 0],
    ]);
    console.log(
      'R1_F17_D3_BUCKET_WEB',
      JSON.stringify({ confirmed: '3/0.9170t', groups: 2, sameWeightDistinct: true, corrected: 'A/优等品/305.5:1->0' }),
    );
  } finally {
    await verify.close();
  }
});

test('R1-17 10,000 桶大表格：分页显示全部、跨页输入保留、提交 bucketGroups 全量身份不截断', async ({ page }) => {
  test.setTimeout(300000);
  trackR1Owned();
  await openApp(page);
  const suffix = randomUUID().slice(0, 8);
  const product = await createProduct(page, `万桶分页-${suffix}`);
  const warehouse = await createWarehouse(page, `万桶仓-${suffix}`);
  // 直接播种 10,000 个实际库存桶（100g..1,000,000g 各一个，100g 整数倍；未分批/未分级），不写任何业务单据。
  const db = e2eDatabase();
  try {
    for (let start = 0; start < 10_000; start += 500) {
      const values: string[] = [];
      const params: unknown[] = [];
      for (let index = start; index < start + 500; index += 1) {
        values.push('(?,?,?,NULL,NULL,?,5,0,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3))');
        params.push(warehouse.code, 'DEMO-SUPPLIER', product.id, (index + 1) * 100);
      }
      await db.run(
        `INSERT INTO stock_buckets(warehouse_code,owner_code,product_id,batch_id,grade,piece_weight_grams,pieces,is_shadow,created_at,updated_at) VALUES ${values.join(',')}`,
        params,
      );
    }
    expect(
      Number((await db.get(`SELECT COUNT(*) AS n FROM stock_buckets WHERE product_id=? AND is_shadow=0`, [product.id]))?.n),
    ).toBe(10_000);
  } finally {
    await db.close();
  }
  const created = await post(page, '/outbound', {
    warehouseCode: warehouse.code,
    customerCode: 'DEMO-CUST-1',
    vehicleNo: '苏F80807',
    lines: [
      {
        productCode: product.id,
        plannedPackages: 2,
        plannedWeightGrams: 1000100,
        measureMode: 'piece_weight',
      },
    ],
  });
  expect(created.status()).toBe(200);
  const order = detailSchema.parse((await created.json()).data);
  r1Owned()?.order(order.id);
  await page.goto(`/outbound/${order.id}`);
  await enterShipment(page);
  const picker = page.getByTestId(`bucket-picker-${order.lines[0]!.id}`);
  // 分页：默认每页 50 行，显示总桶数 10,000，全部可定位（不是只返回/只渲染前 200）。
  await expect(picker).toContainText('共 10000 条件重库存明细');
  await expect(picker.locator('.ant-table-tbody tr[data-row-key]')).toHaveCount(50);
  const labels = await picker.getByRole('spinbutton').evaluateAll((nodes) => nodes.map((node) => node.getAttribute('aria-label')));
  expect(labels[0]).toBe('本次件数 1 0.1 批号 未分批 等级 未分级');
  // 第 1 页首桶（0.1kg）填 1 件；失焦提交并确认合计已包含该桶后再翻页。
  const firstInput = picker.getByRole('spinbutton', { name: /^本次件数 1 0\.1 批号 未分批 等级 未分级$/ });
  await firstInput.fill('1');
  await firstInput.press('Tab');
  // 首桶 100g = 0.1kg = 0.0001 吨（吨保留 4 位）。
  await expect(picker.getByRole('status')).toContainText('已选 1 件 / 0.0001 吨');
  // 跳到最后一页（第 200 页）：最后一个桶 1000kg 填 1 件。
  await picker.locator('.ant-pagination-item-200').click();
  const lastInput = picker.getByRole('spinbutton', { name: /^本次件数 1 1000 批号 未分批 等级 未分级$/ });
  await expect(lastInput).toBeVisible();
  await lastInput.fill('1');
  await lastInput.press('Tab');
  await expect(picker.getByRole('status')).toContainText('已选 2 件 / 1.0001 吨');
  // 回到第 1 页：跨页输入仍在（表单值按完整桶键保留，不因换页丢失），合计仍为两页之和。
  await picker.locator('.ant-pagination-item-1').click();
  await expect(picker.getByRole('spinbutton', { name: /^本次件数 1 0\.1 批号 未分批 等级 未分级$/ })).toHaveValue('1');
  await expect(picker.getByRole('status')).toContainText('已选 2 件 / 1.0001 吨');
  let submitted: { lines: Array<Record<string, unknown>> } | null = null;
  await page.route('**/api/v1/outbound/*/shipments', async (route) => {
    if (route.request().method() !== 'POST') return route.continue();
    submitted = JSON.parse(route.request().postData() ?? '{}');
    return route.continue();
  });
  await page.getByRole('button', { name: '确认本次发货', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByTestId('confirm-bucket-lines')).toContainText('未分批 · 未分级 · 0.1 kg × 1 件');
  await expect(dialog.getByTestId('confirm-bucket-lines')).toContainText('1000 kg × 1 件');
  await dialog.getByRole('button', { name: '确认发货', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  expect(submitted).toBeTruthy();
  const sentLine = (submitted as unknown as { lines: Array<Record<string, unknown>> }).lines[0]!;
  expect(sentLine.buckets).toBeUndefined();
  expect(sentLine.actualPackages).toBe(2);
  expect(sentLine.actualWeightGrams).toBe(1000100);
  // 同一 (未分批,未分级) 合并一组 amounts，含跨页选择的两个实际件重；其余 9,998 桶未选不提交、不被截断成前 200。
  expect(sentLine.bucketGroups).toEqual([
    { batchId: null, grade: null, amounts: [[100, 1], [1000000, 1]] },
  ]);
  const check = e2eDatabase();
  try {
    const rows = await check.all(
      `SELECT piece_weight_grams AS grams, pieces FROM stock_buckets
       WHERE product_id=? AND is_shadow=0 AND piece_weight_grams IN (100,500000,1000000) ORDER BY piece_weight_grams`,
      [product.id],
    );
    expect(rows.map((row) => [Number(row.grams), Number(row.pieces)])).toEqual([
      [100, 4],
      [500000, 5],
      [1000000, 4],
    ]);
    expect(
      Number((await check.get(`SELECT COUNT(*) AS n FROM stock_buckets WHERE product_id=? AND is_shadow=0`, [product.id]))?.n),
    ).toBe(10_000);
    console.log(
      'R1_F17_10K_BUCKET_WEB',
      JSON.stringify({ candidates: 10_000, pages: 200, pageSize: 50, selected: 2, crossPageKept: true, truncated: false }),
    );
  } finally {
    await check.close();
  }
});

test('R1-17 10,000 桶更正大表格：分页显示全部原桶、跨页更正输入保留、提交全量绝对件数 bucketGroups 不截断', async ({ page }) => {
  test.setTimeout(300000);
  trackR1Owned();
  await openApp(page);
  const suffix = randomUUID().slice(0, 8);
  const product = await createProduct(page, `万桶更正-${suffix}`);
  const warehouse = await createWarehouse(page, `万桶更正仓-${suffix}`);
  const weights = Array.from({ length: 10_000 }, (_, index) => (index + 1) * 100);
  const totalGrams = weights.reduce((sum, grams) => sum + grams, 0);
  // 播种 10,000 个实际库存桶（每桶 5 件），再通过确认接口一次性实发全部 10,000 桶（每桶 1 件），形成可更正的原确认记录。
  const db = e2eDatabase();
  try {
    for (let start = 0; start < 10_000; start += 500) {
      const values: string[] = [];
      const params: unknown[] = [];
      for (let index = start; index < start + 500; index += 1) {
        values.push('(?,?,?,NULL,NULL,?,5,0,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3))');
        params.push(warehouse.code, 'DEMO-SUPPLIER', product.id, (index + 1) * 100);
      }
      await db.run(
        `INSERT INTO stock_buckets(warehouse_code,owner_code,product_id,batch_id,grade,piece_weight_grams,pieces,is_shadow,created_at,updated_at) VALUES ${values.join(',')}`,
        params,
      );
    }
  } finally {
    await db.close();
  }
  const created = await post(page, '/outbound', {
    warehouseCode: warehouse.code,
    customerCode: 'DEMO-CUST-1',
    vehicleNo: '苏F80807',
    lines: [
      {
        productCode: product.id,
        plannedPackages: 10_000,
        plannedWeightGrams: 1_000_000_000,
        measureMode: 'piece_weight',
      },
    ],
  });
  expect(created.status(), await created.text()).toBe(200);
  const order = detailSchema.parse((await created.json()).data);
  r1Owned()?.order(order.id);
  const confirmed = await post(page, `/outbound/${order.id}/shipments`, {
    revision: order.revision,
    digest: order.digest,
    vehicleNo: '苏F80807',
    lines: [
      {
        lineId: order.lines[0]!.id,
        lineDisposition: 'shipped',
        actualPackages: 10_000,
        actualWeightGrams: totalGrams,
        overageReason: '万桶整单核对',
        bucketGroups: [{ batchId: null, grade: null, amounts: weights.map((grams) => [grams, 1]) }],
      },
    ],
  });
  expect(confirmed.ok(), await confirmed.text()).toBe(true);

  await page.goto(`/outbound/${order.id}`);
  // R24-M1：该单已有 10,000 个实际桶的确认记录，详情首屏（含更正摘要）在开发模式冷加载可超过默认 5s。
  // 显式给足首屏加载预算，并等“数量更正”入口可见且可点击后再进入；不给后续断言/分页口径设更宽的阈值。
  await expect(page.getByTestId('shipment-records')).toBeVisible({ timeout: 30_000 });
  await openDetailMore(page);
  const correctButton = page.getByTestId('document-bottom-actions').getByRole('button', { name: '数量更正' });
  await expect(correctButton).toBeVisible({ timeout: 30_000 });
  await expect(correctButton).toBeEnabled({ timeout: 30_000 });
  await correctButton.click();
  const drawer = page.getByRole('dialog', { name: /数量更正/ });
  const table = drawer.getByTestId('correction-buckets');
  // antd v6 的 data-testid 落在内层 .ant-table 上，分页条在外层 wrapper；分页断言/翻页用分页条定位。
  const pager = drawer.locator('.ant-table-pagination');
  // 10,000 桶初始化/首次渲染在开发模式较慢：显式放宽“出现”的等待，不改变任何断言口径。
  await expect(table).toBeVisible({ timeout: 30000 });
  await expect(pager).toContainText('共 10000 条件重明细', { timeout: 20000 });
  await expect(table.locator('tbody tr[data-row-key]')).toHaveCount(50);
  // 第 1 页：0.1kg 原桶 1 → 0；差额立即可见（-1 件 / -0.0001 吨）。
  const firstInput = table.getByRole('spinbutton', { name: /^0\.1 千克 更正后件数/ });
  await expect(firstInput).toHaveValue('1');
  await firstInput.fill('0');
  await firstInput.press('Tab');
  await expect(drawer).toContainText('本次差额：-1 件 / -0.0001 吨');
  // 最后一页（第 200 页）：1000kg 原桶 1 → 0；合计跨页累计为 -2 件 / -1.0001 吨。
  await pager.locator('.ant-pagination-item-200').click();
  const lastInput = table.getByRole('spinbutton', { name: /^1000 千克 更正后件数/ });
  await expect(lastInput).toHaveValue('1', { timeout: 20000 });
  await lastInput.fill('0');
  await lastInput.press('Tab');
  await expect(drawer).toContainText('本次差额：-2 件 / -1.0001 吨');
  // 回到第 1 页：跨页输入仍在（0.1kg 为 0），差额不变。
  await pager.locator('.ant-pagination-item-1').click();
  await expect(table.getByRole('spinbutton', { name: /^0\.1 千克 更正后件数/ })).toHaveValue('0', { timeout: 20000 });
  await expect(drawer).toContainText('本次差额：-2 件 / -1.0001 吨');

  await drawer.getByLabel('更正原因', { exact: true }).fill('万桶分页更正：首尾两桶各少发 1 件');
  let correctionBody: {
    lines: Array<{ bucketGroups?: Array<{ batchId: string | null; grade: string | null; amounts: number[][] }>; buckets?: unknown }>;
  } | null = null;
  await page.route('**/api/v1/outbound/*/corrections', async (route) => {
    if (route.request().method() !== 'POST') return route.continue();
    correctionBody = JSON.parse(route.request().postData() ?? '{}');
    return route.continue();
  });
  await drawer.getByRole('button', { name: '核对并提交' }).click();
  const modal = page.getByRole('dialog').filter({ hasText: '确认提交数量更正？' });
  await expect(modal).toContainText('差额 -2 件（1 件 = 1 包） / -1.0001 吨', { timeout: 20000 });
  await modal.getByRole('button', { name: '确认更正并入账' }).click();
  // 10,000 桶更正入账后失效重取/重渲染较慢（开发模式）：放宽关闭等待；仍要求抽屉与确认弹窗最终都关闭。
  await expect(drawer).toHaveCount(0, { timeout: 30000 });
  expect(correctionBody).toBeTruthy();
  const correctionLine = (correctionBody as unknown as {
    lines: Array<{ bucketGroups?: Array<{ batchId: string | null; grade: string | null; amounts: number[][] }>; buckets?: unknown }>;
  }).lines[0]!;
  // 只提交 bucketGroups：保留全部 10,000 个原确认桶的全量绝对件数（含 0），不截断、不把未挂载页的输入当 0。
  expect(correctionLine.buckets).toBeUndefined();
  const groups = correctionLine.bucketGroups ?? [];
  expect(groups).toHaveLength(1);
  expect(groups[0]!.batchId).toBeNull();
  expect(groups[0]!.grade).toBeNull();
  const amounts = groups[0]!.amounts;
  expect(amounts).toHaveLength(10_000);
  const byGram = new Map(amounts.map(([grams, pieces]) => [grams, pieces]));
  expect(byGram.get(100)).toBe(0);
  expect(byGram.get(500000)).toBe(1);
  expect(byGram.get(1000000)).toBe(0);
  // 其余 9,998 个原桶保持原有效件数 1（既未被截断成 0，也未因分页丢失输入）。
  expect(amounts.filter(([, pieces]) => pieces === 1)).toHaveLength(9_998);
  const check = e2eDatabase();
  try {
    // 更正只按原桶键回加首尾两桶各 1 件（4→5）；中间桶保持已发后的 4 件。
    const rows = await check.all(
      `SELECT piece_weight_grams AS grams, pieces FROM stock_buckets
       WHERE product_id=? AND is_shadow=0 AND piece_weight_grams IN (100,500000,1000000) ORDER BY piece_weight_grams`,
      [product.id],
    );
    expect(rows.map((row) => [Number(row.grams), Number(row.pieces)])).toEqual([
      [100, 5],
      [500000, 4],
      [1000000, 5],
    ]);
    console.log(
      'R1_F17_10K_CORRECTION_WEB',
      JSON.stringify({ originalBuckets: 10_000, pageSize: 50, submittedAmounts: 10_000, crossPageKept: true, zeroed: 2, truncated: false }),
    );
  } finally {
    await check.close();
  }
});

test('R1-11/F08 Web 件重更正只提交变化行：仅逐桶重分配（行合计不变）也算变化，未变化行不发且原桶全量列出含 0', async ({ page }) => {
  test.setTimeout(180000);
  trackR1Owned();
  await openApp(page);
  const suffix = randomUUID().slice(0, 8);
  const productA = await createProduct(page, `桶变化行A-${suffix}`);
  const productB = await createProduct(page, `桶变化行B-${suffix}`);
  const warehouse = await createWarehouse(page, `桶变化行仓-${suffix}`);
  const created = await post(page, '/inbound', {
    warehouseCode: warehouse.code,
    supplierCode: 'DEMO-SUPPLIER',
    lines: [
      // A：3 件 / 600000g（0.1+0.2+0.3kg 各 1 件）；B：2 件 / 611500g（305.5+306kg 各 1 件）。
      { productCode: productA.id, packages: 3, weightGrams: 600000, measureMode: 'piece_weight', pieceWeightsGrams: [100000, 200000, 300000] },
      { productCode: productB.id, packages: 2, weightGrams: 611500, measureMode: 'piece_weight', pieceWeightsGrams: [305500, 306000] },
    ],
  });
  expect(created.status(), await created.text()).toBe(200);
  const receiptId = (await created.json()).data.id as string;
  r1Owned()?.receipt(receiptId);
  const confirmed = await post(page, `/inbound/${receiptId}/confirm`, {});
  expect(confirmed.status(), await confirmed.text()).toBe(200);
  const before = (await (await page.request.get(`/api/v1/inbound/${receiptId}`)).json()).data;
  const [lineA, lineB] = before.lines as Array<{ id: string }>;

  await page.goto(`/inbound/${receiptId}`);
  const action = page.getByTestId('document-bottom-actions').getByRole('button', { name: '数量更正' });
  await expect(action).toBeVisible({ timeout: 30000 });
  await action.click();
  const drawer = page.getByRole('dialog', { name: /数量更正/ });
  const tables = drawer.getByTestId('correction-buckets');
  await expect(tables).toHaveCount(2);
  const tableA = tables.nth(0);
  await expect(tableA).toBeVisible({ timeout: 30000 });
  // 初始 A 三桶（100/200/300kg）各 1 件 → 改成 [0, 3, 0]：总件数仍 3、总重量仍 600000g（行合计不变），只有桶分布变化。
  const inputA = (kilograms: string) => tableA.getByRole('spinbutton', { name: new RegExp(`^${kilograms.replace('.', '\\.')} 千克 更正后件数`) });
  await expect(inputA('100')).toHaveValue('1');
  await expect(inputA('200')).toHaveValue('1');
  await expect(inputA('300')).toHaveValue('1');
  await inputA('100').fill('0');
  await inputA('200').fill('3');
  await inputA('300').fill('0');
  await expect(drawer).toContainText('本次差额：+0 件 / +0.0000 吨');
  await drawer.getByLabel('更正原因', { exact: true }).fill('仅调整 A 的实际桶分布，B 不变');

  let submitted: { lines: Array<Record<string, unknown>> } | null = null;
  await page.route(`**/api/v1/inbound/${receiptId}/corrections`, async (route) => {
    if (route.request().method() !== 'POST') return route.continue();
    submitted = route.request().postDataJSON();
    return route.continue();
  });
  const responded = page.waitForResponse(
    (response) => response.url().endsWith(`/inbound/${receiptId}/corrections`) && response.request().method() === 'POST',
  );
  await drawer.getByRole('button', { name: '核对并提交' }).click();
  const modal = page.getByRole('dialog').filter({ hasText: '确认提交数量更正？' });
  await expect(modal).toContainText('差额 +0 件（1 件 = 1 包） / +0.0000 吨');
  await modal.getByRole('button', { name: '确认更正并入账' }).click();
  expect((await responded).status()).toBe(200);
  await expect(drawer).toHaveCount(0, { timeout: 20000 });
  expect(submitted).toBeTruthy();
  const sentLines = (submitted as unknown as { lines: Array<Record<string, unknown>> }).lines;
  // 只提交变化的 A 行；B（未变化）不发送。
  expect(sentLines).toHaveLength(1);
  expect(sentLines[0]!.originalLineId).toBe(lineA!.id);
  expect(sentLines[0]!.packages).toBe(3);
  expect(sentLines[0]!.weightGrams).toBe(600000);
  // 发送行仍全量列出原确认实际桶的绝对件数（含 0）；不裁剪为仅非零桶，不改“未列出=0”语义。
  expect(sentLines[0]!.buckets).toBeUndefined();
  expect(sentLines[0]!.bucketGroups).toEqual([
    { batchId: null, grade: null, amounts: [[100000, 0], [200000, 3], [300000, 0]] },
  ]);
  expect(sentLines.some((line) => line.originalLineId === lineB!.id)).toBe(false);

  const db = e2eDatabase();
  try {
    const rows = await db.all(
      `SELECT product_id AS productId, piece_weight_grams AS grams, pieces FROM stock_buckets
       WHERE product_id IN (?,?) AND is_shadow=0 ORDER BY product_id, piece_weight_grams`,
      [productA.id, productB.id],
    );
    const byProduct = new Map<string, Array<[number, number]>>();
    for (const row of rows) {
      const list = byProduct.get(String(row.productId)) ?? [];
      list.push([Number(row.grams), Number(row.pieces)]);
      byProduct.set(String(row.productId), list);
    }
    // A 的桶按原桶键分别回写：[1,1,1] → [0,3,0]；B 的原桶完全未动（[1,1]）。
    expect(byProduct.get(productA.id)).toEqual([[100000, 0], [200000, 3], [300000, 0]]);
    expect(byProduct.get(productB.id)).toEqual([[305500, 1], [306000, 1]]);
    const detail = (await (await page.request.get(`/api/v1/inbound/${receiptId}`)).json()).data;
    // 行合计差额为 0（仅桶重分配），但更正记录仍真实入账。
    expect(detail.corrections.latest).toBeTruthy();
    expect(detail.corrections.delta.packages).toBe(0);
    expect(detail.corrections.delta.weightGrams).toBe(0);
    console.log(
      'R1_F08_ONLY_BUCKET_CHANGE_E2E',
      JSON.stringify({ sentLines: 1, changedLine: 'A', unchangedLineSent: false, bucketAmounts: [[100000, 0], [200000, 3], [300000, 0]], rowDelta: '0件/0g' }),
    );
  } finally {
    await db.close();
  }
});
