import { randomUUID } from 'node:crypto';
import { expect, type Page } from '@playwright/test';
import { test } from './list-test';
import { confirmReceipt, e2eDatabase, post, screenshotWidths } from './inventory-helpers';

interface Product {
  id: string;
  name: string;
}

async function openApp(page: Page) {
  // 先打开工作台，等 Umi dev server 编译完成并挂上 /api 代理再走接口。
  await page.goto('/');
  await expect(page.getByRole('heading', { name: '工作台', exact: true })).toBeVisible({ timeout: 120000 });
}

async function createProduct(page: Page, name: string): Promise<Product> {
  const response = await post(page, '/master/products', { ownerCode: 'DEMO-SUPPLIER', name, model: '1.5dtex * 38mm' });
  expect(response.status()).toBe(200);
  return (await response.json()).data as Product;
}

async function createBatch(page: Page, productId: string, batchNo: string) {
  const response = await post(page, '/master/batches', { ownerCode: 'DEMO-SUPPLIER', productId, batchNo });
  expect(response.status()).toBe(200);
  return (await response.json()).data as { id: string; batchNo: string };
}

async function createWarehouse(page: Page, name: string): Promise<{ code: string; name: string }> {
  const response = await post(page, '/master/warehouses', { name });
  expect(response.status()).toBe(200);
  return (await response.json()).data as { code: string; name: string };
}

/** 独立仓库建件重入库单，避免共享 DEMO-WH 的库存/盘点数据相互污染。 */
async function createPieceReceipt(
  page: Page,
  warehouseCode: string,
  line: {
    productCode: string;
    batchId: string;
    grade: string;
    pieceWeightsGrams: number[];
  },
) {
  const created = await post(page, '/inbound', {
    warehouseCode,
    supplierCode: 'DEMO-SUPPLIER',
    lines: [
      {
        productCode: line.productCode,
        packages: line.pieceWeightsGrams.length,
        weightGrams: line.pieceWeightsGrams.reduce((sum, grams) => sum + grams, 0),
        measureMode: 'piece_weight',
        batchId: line.batchId,
        grade: line.grade,
        pieceWeightsGrams: line.pieceWeightsGrams,
      },
    ],
  });
  expect(created.status()).toBe(200);
  return (await created.json()).data.id as string;
}

async function confirmByUi(page: Page, receiptId: string) {
  const confirmed = page.waitForResponse(
    (response) =>
      response.request().method() === 'POST' &&
      new URL(response.url()).pathname === `/api/v1/inbound/${receiptId}/confirm`,
  );
  await confirmReceipt(page, receiptId);
  expect((await confirmed).ok()).toBe(true);
}

async function bucketPieces(page: Page, productId: string) {
  const db = e2eDatabase();
  try {
    const rows = await db.all(
      `SELECT piece_weight_grams AS grams,pieces FROM stock_buckets
      WHERE product_id=? AND is_shadow=0 ORDER BY piece_weight_grams`,
      [productId],
    );
    return rows.map((row) => [Number(row.grams), Number(row.pieces)]);
  } finally {
    await db.close();
  }
}

test('P3-3b2c 入库件重桶更正：按原桶键填件数、二次确认、桶层记账且聚合零变化', async ({ page }) => {
  test.setTimeout(240000);
  await openApp(page);
  const suffix = randomUUID().slice(0, 8);
  const product = await createProduct(page, `入库桶更正-${suffix}`);
  const batch = await createBatch(page, product.id, `C-${suffix}`);
  const warehouse = await createWarehouse(page, `入库桶更正仓-${suffix}`);
  const receiptId = await createPieceReceipt(page, warehouse.code, {
    productCode: product.id,
    batchId: batch.id,
    grade: '优等品',
    pieceWeightsGrams: [305500, 305500, 306000],
  });
  await confirmByUi(page, receiptId);
  expect(await bucketPieces(page, product.id)).toEqual([
    [305500, 2],
    [306000, 1],
  ]);

  // 更正抽屉：件重行展示原桶键、原单件数、当前有效件数，按绝对件数填写更正后件数。
  await page.getByTestId('document-bottom-actions').getByRole('button', { name: '数量更正' }).click();
  const drawer = page.getByRole('dialog', { name: /数量更正/ });
  const table = drawer.getByTestId('correction-buckets');
  await expect(table).toBeVisible();
  await expect(drawer.getByRole('columnheader', { name: '原单件数' })).toBeVisible();
  await expect(drawer.getByRole('columnheader', { name: '当前有效件数' })).toBeVisible();
  const rows = table.locator('tbody tr[data-row-key]');
  await expect(rows).toHaveCount(2);
  const row305 = rows.filter({ hasText: '305.5 kg' });
  // P13 列序：批号、等级、具体件重、原单件数、当前有效件数、更正后件数（原单件数/当前有效件数在第 4/5 列）。
  await expect(row305.locator('td').nth(3)).toHaveText('2');
  await expect(row305.locator('td').nth(4)).toHaveText('2');
  await expect(rows.filter({ hasText: '306 kg' }).locator('td').nth(3)).toHaveText('1');
  await drawer.getByLabel('305.5 千克 更正后件数').fill('1');
  await expect(drawer).toContainText('本次差额：-1 件 / -0.3055 吨');
  await expect(drawer).toContainText('更正后 2 件 / 0.6115 吨');
  await drawer.getByLabel('更正原因', { exact: true }).fill('P3-3b2c 入库件重桶更正：305.5 少录 1 件');
  await screenshotWidths(page, 'p3-3b2c-inbound-bucket-correction');

  await drawer.getByRole('button', { name: '核对并提交' }).click();
  const modal = page.getByRole('dialog').filter({ hasText: '确认提交数量更正？' });
  await expect(modal).toContainText('-1 件（1 件 = 1 包）');
  await modal.getByRole('button', { name: '确认更正并入账' }).click();
  await expect(drawer).toHaveCount(0);

  // 桶层只改原桶键件数；按包数和吨数登记与 046 不参与入库更正。
  expect(await bucketPieces(page, product.id)).toEqual([
    [305500, 1],
    [306000, 1],
  ]);
  const db = e2eDatabase();
  try {
    const correction = await db.get('SELECT id FROM document_corrections WHERE inbound_receipt_id=?', [receiptId]);
    const correctionId = String(correction!.id);
    const evidence = await db.all(
      `SELECT piece_weight_grams AS grams,pieces_before AS beforePieces,pieces_after AS afterPieces,
        pieces_delta AS delta,inbound_receipt_id AS receiptId,correction_id AS correctionRef
       FROM stock_journal WHERE correction_id=? AND inventory_layer='bucket'`,
      [correctionId],
    );
    expect(
      evidence.map((row) => [
        Number(row.grams),
        Number(row.beforePieces),
        Number(row.afterPieces),
        Number(row.delta),
        row.receiptId,
        row.correctionRef,
      ]),
    ).toEqual([[305500, 2, 1, -1, null, correctionId]]);
    const lineEvidence = await db.get(
      `SELECT packages_before AS packagesBefore,packages_after AS packagesAfter,packages_delta AS packagesDelta,
        tonnes_before AS tonnesBefore,tonnes_after AS tonnesAfter,tonnes_delta AS tonnesDelta
       FROM document_correction_lines WHERE correction_id=?`,
      [correctionId],
    );
    expect([
      Number(lineEvidence!.packagesBefore),
      Number(lineEvidence!.packagesAfter),
      Number(lineEvidence!.packagesDelta),
      Number(lineEvidence!.tonnesBefore),
      Number(lineEvidence!.tonnesAfter),
      Number(lineEvidence!.tonnesDelta),
    ]).toEqual([3, 2, -1, 0.917, 0.6115, -0.3055]);
    expect(Number((await db.get('SELECT COUNT(*) AS count FROM stock_aggregate WHERE product_code=?', [product.id])).count)).toBe(
      0,
    );
    expect(
      Number(
        (
          await db.get('SELECT COUNT(*) AS count FROM document_correction_bucket_lines WHERE correction_id=?', [
            correctionId,
          ])
        ).count,
      ),
    ).toBe(0);
  } finally {
    await db.close();
  }

  // 详情更正记录显示有效桶件数与本次逐桶差额。
  await expect(page.getByTestId('date-correction-panel')).toBeVisible();
  await page.getByTestId('date-correction-panel').locator('summary').click();
  const panel = page.getByTestId('correction-summary');
  await expect(panel).toContainText('有效数量');
  await expect(panel).toContainText('2 包 / 0.6115 吨');
  await expect(panel).toContainText('更正1 · 已被更正：-1 包');
  await expect(panel.getByTestId('correction-bucket-summary')).toContainText('305.5 kg 1 件');
  await expect(panel.getByTestId('correction-bucket-record')).toContainText('305.5 kg：2 → 1 件（-1）');

  // 撤销预览按层列出原桶键的当前/反向/补偿后件数，执行后逐桶净额归零、按包数和吨数登记仍为零。
  await page.getByRole('button', { name: '核对撤销误确认' }).click();
  const undo = page.getByRole('dialog', { name: /撤销误确认/ });
  await expect(undo).toContainText('撤销后，按原货主、仓库、商品、批号、等级和单件重量恢复件数。按包数和吨数登记的库存不变。');
  await expect(undo).toContainText('当前件数');
    await expect(undo).toContainText('撤销时增减件数');
    await expect(undo).toContainText('撤销后件数');
  await expect(undo).toContainText('-1 件');
  await screenshotWidths(page, 'p3-3b2c-inbound-bucket-reverse');
  await undo.getByLabel('误确认原因', { exact: true }).fill('P3-3b2c 入库件重桶撤销验收：核对原桶流水后冲回');
  await page.getByRole('button', { name: '确认撤销入账', exact: true }).click();
  await expect(page.getByText('已撤销确认 · 原单已终结', { exact: true })).toBeVisible();

  expect(await bucketPieces(page, product.id)).toEqual([
    [305500, 0],
    [306000, 0],
  ]);
  const closed = e2eDatabase();
  try {
    const receipt = await closed.get('SELECT status,posting_state AS postingState FROM inbound_receipts WHERE id=?', [
      receiptId,
    ]);
    expect([receipt!.status, receipt!.postingState]).toEqual(['cancelled', 'reversed']);
    // 更正桶行按既有 stock.correct 口径写 correction_id、inbound_receipt_id=NULL；
    // 按商品汇总确认 + 更正 + 反向后净额应为 0（撤销不丢下更正链）。
    const net = await closed.get(
      `SELECT SUM(pieces_delta) AS net FROM stock_journal WHERE product_id=? AND inventory_layer='bucket'`,
      [product.id],
    );
    expect(Number(net!.net)).toBe(0);
    expect(
      Number((await closed.get('SELECT COUNT(*) AS count FROM stock_aggregate WHERE product_code=?', [product.id])).count),
    ).toBe(0);
  } finally {
    await closed.close();
  }
  console.log(
    'P3_3B2C_INBOUND_BUCKET_CORRECTION_WEB',
    JSON.stringify({ corrected: '305.5:2->1', aggregate: 'unchanged-0', reversal: 'net-0', widths: [1440, 1280] }),
  );
});

test('P3-3b2c 混合入库单撤销预览同时列出按包数和吨数登记与按件重登记，执行后两层各自归零', async ({ page }) => {
  test.setTimeout(180000);
  await openApp(page);
  const suffix = randomUUID().slice(0, 8);
  const pieceProduct = await createProduct(page, `入库桶混合-${suffix}`);
  const aggregateProduct = await createProduct(page, `入库聚合混合-${suffix}`);
  const batch = await createBatch(page, pieceProduct.id, `M-${suffix}`);
  const warehouse = await createWarehouse(page, `入库桶混合仓-${suffix}`);
  const created = await post(page, '/inbound', {
    warehouseCode: warehouse.code,
    supplierCode: 'DEMO-SUPPLIER',
    lines: [
      {
        productCode: pieceProduct.id,
        packages: 2,
        weightGrams: 611000,
        measureMode: 'piece_weight',
        batchId: batch.id,
        grade: '优等品',
        pieceWeightsGrams: [305500, 305500],
      },
      { productCode: aggregateProduct.id, packages: 2, weightGrams: 600000 },
    ],
  });
  expect(created.status()).toBe(200);
  const receiptId = (await created.json()).data.id as string;
  expect((await post(page, `/inbound/${receiptId}/confirm`, {})).status()).toBe(200);

  await page.goto(`/inbound/${receiptId}`);
  await page.getByRole('button', { name: '核对撤销误确认' }).click();
  const undo = page.getByRole('dialog', { name: /撤销误确认/ });
  await expect(undo).toContainText('撤销后，按原货主、仓库、商品、批号、等级和单件重量恢复件数。按包数和吨数登记的库存不变。');
  await expect(undo.getByText('当前件数', { exact: true })).toHaveCount(1);
  await expect(undo.getByText('当前库存', { exact: true })).toHaveCount(1);
  await expect(undo).toContainText('当前库存');
  await screenshotWidths(page, 'p3-3b2c-inbound-mixed-reverse-preview');
  await undo.getByLabel('误确认原因', { exact: true }).fill('P3-3b2c 混合入库单撤销验收');
  await page.getByRole('button', { name: '确认撤销入账', exact: true }).click();
  await expect(page.getByText('已撤销确认 · 原单已终结', { exact: true })).toBeVisible();

  const db = e2eDatabase();
  try {
    const layers = await db.all(
      `SELECT inventory_layer AS layer,COUNT(*) AS count FROM stock_journal
       WHERE inbound_receipt_id=? GROUP BY inventory_layer ORDER BY inventory_layer`,
      [receiptId],
    );
    expect(layers.map((row) => [row.layer, Number(row.count)])).toEqual([
      ['aggregate', 2],
      ['bucket', 2],
    ]);
    const stock = await db.get('SELECT packages,weight_tonnes AS tonnes FROM stock_aggregate WHERE product_code=?', [
      aggregateProduct.id,
    ]);
    expect([Number(stock!.packages), Number(stock!.tonnes)]).toEqual([0, 0]);
    expect(await bucketPieces(page, pieceProduct.id)).toEqual([[305500, 0]]);
  } finally {
    await db.close();
  }
  console.log(
    'P3_3B2C_INBOUND_MIXED_REVERSE_WEB',
    JSON.stringify({ preview: 'aggregate+bucket', journal: 'aggregate:2,bucket:2', stock: '0/0' }),
  );
});

test('P3-3b2c 同桶键后续入库后撤销预览阻断并零写入', async ({ page }) => {
  test.setTimeout(180000);
  await openApp(page);
  const suffix = randomUUID().slice(0, 8);
  const product = await createProduct(page, `入库桶阻断-${suffix}`);
  const batch = await createBatch(page, product.id, `D-${suffix}`);
  const warehouse = await createWarehouse(page, `入库桶阻断仓-${suffix}`);
  const first = await createPieceReceipt(page, warehouse.code, {
    productCode: product.id,
    batchId: batch.id,
    grade: '优等品',
    pieceWeightsGrams: [305500],
  });
  expect((await post(page, `/inbound/${first}/confirm`, {})).status()).toBe(200);
  const later = await createPieceReceipt(page, warehouse.code, {
    productCode: product.id,
    batchId: batch.id,
    grade: '优等品',
    pieceWeightsGrams: [305500],
  });
  expect((await post(page, `/inbound/${later}/confirm`, {})).status()).toBe(200);

  const preview = await page.request.get(`/api/v1/inbound/${first}/lifecycle`);
  expect(preview.status()).toBe(200);
  const previewBody = (await preview.json()).data;
  expect(previewBody.blockers.map((blocker: { code: string }) => blocker.code)).toContain('DOWNSTREAM_DEPENDENCY');

  await page.goto(`/inbound/${first}`);
  // P15-B：阻断原因改由 document-lifecycle/reason-copy 的中文映射渲染，不再直拼服务端 message。
  await expect(page.getByTestId('document-bottom-actions').getByText(/已有后续库存动作，禁止自动撤销/)).toBeVisible();
  await expect(page.getByRole('button', { name: '核对撤销误确认' })).toHaveCount(0);
  await screenshotWidths(page, 'p3-3b2c-inbound-bucket-blocked');
  expect(await bucketPieces(page, product.id)).toEqual([[305500, 2]]);
  console.log('P3_3B2C_INBOUND_BUCKET_BLOCKED_WEB', JSON.stringify({ code: 'DOWNSTREAM_DEPENDENCY', wrote: 0 }));
});
