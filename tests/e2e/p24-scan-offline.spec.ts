import { randomUUID } from 'node:crypto';
import { expect } from '@playwright/test';
import { detailSchema } from '@wms/contracts';
import { test } from './list-test';
import { e2eDatabase, inventoryCell, screenshotWidths } from './inventory-helpers';
import { addV1Fixture } from '../../apps/api/tests/catalog-fixture';
import { pdaToken } from './catalog-helpers';
import { fact } from '../../apps/api/tests/fixture';
import { E2E_WEB_ORIGIN } from '../../scripts/e2e-endpoints';
import type { Database } from '../../apps/api/src/db/mysql';

const ORIGIN = { Origin: E2E_WEB_ORIGIN };
async function addProduct(db: Database, code: string, name: string) {
  await db.run(
    `INSERT INTO master_products(id,code,name,active,created_at,updated_at,origin_kind,inventory_eligible,owner_code,source_del_flag)
     VALUES(?,?,?,1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3),'legacy',1,'DEMO-SUPPLIER',0)`,
    [randomUUID(), code, name],
  );
}
async function stockFingerprint(db: Database) {
  return {
    stock: await db.all(
      'SELECT warehouse_code,owner_code,product_code,packages,weight_tonnes FROM stock_aggregate ORDER BY warehouse_code,owner_code,product_code',
    ),
    journal: await db.get('SELECT COUNT(*) AS n FROM stock_journal'),
  };
}

test('P24 同品多行保原行/不自动任选；改单后旧离线迟到回传待核对、UUID改正文留证、UI待核对单列排除；库存零变化', async ({
  page,
}) => {
  test.setTimeout(120000);
  const db = e2eDatabase();
  try {
    const cell = await inventoryCell(db);
    const suffix = randomUUID().slice(0, 6);
    const productB = `P24B-${suffix}`;
    await addProduct(db, productB, `P24改品商品B-${suffix}`);
    const barcodes = {
      a1: `P24-A1-${suffix}`,
      a2: `P24-A2-${suffix}`,
      a3: `P24-A3-${suffix}`,
      b1: `P24-B1-${suffix}`,
    };
    for (const barcode of [barcodes.a1, barcodes.a2, barcodes.a3]) {
      await addV1Fixture(db, { barcode, product: cell.productCode, tonnes: '0.3000' });
    }
    await addV1Fixture(db, { barcode: barcodes.b1, product: productB, tonnes: '0.3000' });
    const stockBefore = await stockFingerprint(db);

    // 同品多行：未选目标行时无录入框；选中第 2 行后扫码归入第 2 行；切到第 1 行同码被拒、不自动换行。
    const multi = await page.request.post('/api/v1/outbound', {
      headers: { ...ORIGIN, 'Idempotency-Key': randomUUID() },
      data: {
        ownerCode: 'DEMO-SUPPLIER',
        warehouseCode: cell.warehouseCode,
        customerCode: 'DEMO-CUST-1',
        vehicleNo: 'P24同品多行',
        lines: [
          { productCode: cell.productCode, plannedPackages: 5, plannedWeightGrams: 1500000 },
          { productCode: cell.productCode, plannedPackages: 5, plannedWeightGrams: 1500000 },
        ],
      },
    });
    expect(multi.status()).toBe(200);
    const multiOrder = detailSchema.parse((await multi.json()).data);
    await page.goto(`/outbound/${multiOrder.id}`);
    await page.getByRole('button', { name: '清点工作台', exact: true }).click();
    const drawer = page.getByRole('dialog', { name: /清点工作台/ });
    await expect(drawer.getByLabel('条码或片段', { exact: true })).toHaveCount(0);
    await drawer.getByLabel('目标行', { exact: true }).click();
    await page.locator('.ant-select-dropdown:visible .ant-select-item-option').filter({ hasText: '第 2 行' }).click();
    const input = drawer.getByLabel('条码或片段', { exact: true });
    await input.fill(barcodes.a1);
    await input.press('Enter');
    await expect(drawer.getByText(barcodes.a1, { exact: true }).first()).toBeVisible();
    expect(
      await db.get(
        `SELECT ctx.outbound_line_id AS lineId FROM scan_fact_context ctx
         JOIN scan_facts f ON f.id=ctx.fact_id WHERE f.plan_id=? AND f.barcode=?`,
        [multiOrder.id, barcodes.a1],
      ),
    ).toEqual({ lineId: multiOrder.lines[1]!.id });
    await drawer.getByLabel('目标行', { exact: true }).click();
    await page.locator('.ant-select-dropdown:visible .ant-select-item-option').filter({ hasText: '第 1 行' }).click();
    await input.fill(barcodes.a1);
    await input.press('Enter');
    await expect(drawer.getByRole('alert').filter({ hasText: /该包已归入第 2 行|已录入|已计入/ }).first()).toBeVisible();
    await screenshotWidths(page, 'p24-multi-line');
    await drawer.getByRole('button', { name: /关\s*闭/ }).last().click();

    // 改单：旧行结束 + 新增同货主新商品行；已录旧行事实转待核对，未确认动作不改库存。
    const created = await page.request.post('/api/v1/outbound', {
      headers: { ...ORIGIN, 'Idempotency-Key': randomUUID() },
      data: {
        ownerCode: 'DEMO-SUPPLIER',
        warehouseCode: cell.warehouseCode,
        customerCode: 'DEMO-CUST-1',
        vehicleNo: 'P24改品',
        lines: [{ productCode: cell.productCode, plannedPackages: 5, plannedWeightGrams: 1500000 }],
      },
    });
    expect(created.status()).toBe(200);
    const order = detailSchema.parse((await created.json()).data);
    const lineA = order.lines[0]!;
    const scanned = await page.request.post(`/api/v1/outbound/${order.id}/scan-records`, {
      headers: { ...ORIGIN, 'Idempotency-Key': randomUUID() },
      data: { barcode: barcodes.a3, productCode: cell.productCode, lineId: lineA.id, source: 'scanner' },
    });
    expect(scanned.status(), await scanned.text()).toBe(200);
    const current = detailSchema.parse(
      (await (await page.request.get(`/api/v1/outbound/${order.id}`)).json()).data,
    );
    const changed = await page.request.post(`/api/v1/outbound/${order.id}/plan-changes`, {
      headers: { ...ORIGIN, 'Idempotency-Key': randomUUID() },
      data: {
        revision: current.revision,
        digest: current.digest,
        reason: 'P24 E2E：改品（旧行结束并新增新商品行）',
        changes: [
          { kind: 'end_pending', lineId: lineA.id },
          { kind: 'add_line', productCode: productB, plannedPackages: 5, plannedWeightGrams: 1500000 },
        ],
      },
    });
    expect(changed.status(), await changed.text()).toBe(200);
    const changedBody = (await changed.json()).data;
    const afterChange = detailSchema.parse(changedBody.order ?? changedBody);
    const newLine = afterChange.lines.find((line) => line.productCode === productB)!;
    expect(newLine).toBeTruthy();
    const oldFact = afterChange.facts.find((item) => item.barcode === barcodes.a3)!;
    expect(oldFact.reviewStatus).toBe('pending');

    // PDA 离线迟到回传（旧行/旧商品上下文）：保存为待核对，不丢弃、不重分配到新行。
    const token = await pdaToken(page);
    const offlineFact = fact({ barcode: barcodes.a2, weightGrams: 300000 });
    const offline = await page.request.post(`/api/v1/scan/plans/${order.id}/facts`, {
      headers: { ...ORIGIN, Authorization: `Bearer ${token}` },
      data: {
        schemaVersion: 2,
        fact: offlineFact,
        context: { outboundLineId: lineA.id, sourceSpec: '合成规格', resolvedAt: null },
      },
    });
    expect(offline.status(), await offline.text()).toBe(200);
    // 相同 UUID + 不同正文：拒绝并留存冲突证据，原事实不变。
    const conflict = await page.request.post(`/api/v1/scan/plans/${order.id}/facts`, {
      headers: { ...ORIGIN, Authorization: `Bearer ${token}` },
      data: {
        schemaVersion: 2,
        fact: { ...offlineFact, weightGrams: 280000 },
        context: { outboundLineId: lineA.id, sourceSpec: '合成规格', resolvedAt: null },
      },
    });
    expect(conflict.status()).toBe(409);
    const evidence = await db.get(
      'SELECT reason_code,received_payload_json FROM scan_fact_conflicts WHERE fact_id=? ORDER BY received_at DESC LIMIT 1',
      [offlineFact.id],
    );
    expect(evidence?.reason_code).toBe('payload_mismatch');
    expect(
      await db.get('SELECT weight_tonnes,payload_hash FROM scan_facts WHERE id=?', [offlineFact.id]),
    ).toMatchObject({ weight_tonnes: '0.3000' });
    // 新行新商品离线回传有效（按当前单据/目录）。
    const validFact = fact({ barcode: barcodes.b1, weightGrams: 300000 });
    const valid = await page.request.post(`/api/v1/scan/plans/${order.id}/facts`, {
      headers: { ...ORIGIN, Authorization: `Bearer ${token}` },
      data: {
        schemaVersion: 2,
        fact: validFact,
        context: { outboundLineId: newLine.id, sourceSpec: '合成规格', resolvedAt: null },
      },
    });
    expect(valid.status(), await valid.text()).toBe(200);
    const detailAfter = detailSchema.parse(
      (await (await page.request.get(`/api/v1/outbound/${order.id}`)).json()).data,
    );
    expect(detailAfter.facts.find((item) => item.id === offlineFact.id)?.reviewStatus).toBe('pending');
    expect(detailAfter.facts.find((item) => item.id === validFact.id)?.reviewStatus).toBeUndefined();
    const summary = (await (await page.request.get(`/api/v1/outbound/${order.id}/scan-summary`)).json()).data;
    expect(summary.recorded.packages).toBe(1);
    expect(summary.pendingReview.packages).toBe(2);

    // Web 清点工作台：待核对单列、不计入有效进度；扫旧商品到新行被拒、不自动换行。
    await page.goto(`/outbound/${order.id}`);
    await page.getByRole('button', { name: '清点工作台', exact: true }).click();
    const drawer2 = page.getByRole('dialog', { name: /清点工作台/ });
    await expect(drawer2.getByTestId('counting-pending-review')).toBeVisible();
    await expect(drawer2.getByTestId('counting-pending-review')).toContainText('待核对 2 包');
    await expect(drawer2).toContainText('订单行已取消');
    // 明确选中新商品行（第 2 行）再扫旧商品条码：应被拒，不自动换行。
    await drawer2.getByLabel('目标行', { exact: true }).click();
    await page.locator('.ant-select-dropdown:visible .ant-select-item-option').filter({ hasText: '第 2 行' }).click();
    await drawer2.getByLabel('条码或片段', { exact: true }).fill(barcodes.a2);
    await drawer2.getByLabel('条码或片段', { exact: true }).press('Enter');
    await expect(drawer2.getByRole('alert').filter({ hasText: /不能|不一致|不匹配|商品/ }).first()).toBeVisible();
    const summaryAfterReject = (await (await page.request.get(`/api/v1/outbound/${order.id}/scan-summary`)).json()).data;
    expect(summaryAfterReject.recorded.packages).toBe(1);
    await screenshotWidths(page, 'p24-pending-review');
    await drawer2.getByRole('button', { name: /关\s*闭/ }).last().click();
    // 所有非确认动作（扫码/改单/离线回传/冲突拒绝）库存与流水零变化；Web 未确认不扣库存。
    expect(await stockFingerprint(db)).toEqual(stockBefore);
    console.log(
      'P24_SCAN_OFFLINE_E2E multi_line=kept_line pending=2 valid=1 offline_late=pending uuid_conflict=evidence stock_unchanged=true',
    );
  } finally {
    await db.close();
  }
});
