import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { accountFixture, accountOrigin } from './account-fixture.ts';
import { setBillingClockForTests } from '../src/features/billing/clock.ts';
import { parseDec, formatD, roundD } from '../src/features/billing/decimal.ts';
import { exportInvoiceExcel } from '../src/features/billing/excel/export.ts';
import ExcelJS from 'exceljs';
import JSZip from 'jszip';
import { buildBillingStatementSnapshot } from '../src/features/billing/print/projection.ts';

function key() { return randomUUID(); }
function write(agent: any, method: 'post' | 'put' | 'patch', path: string, body: unknown, idem?: string) {
  const req = agent[method](`/api/v1${path}`).set('Origin', accountOrigin).send(body);
  if (idem) req.set('Idempotency-Key', idem);
  return req;
}
async function unpackXlsxContent(buffer: Buffer): Promise<Array<{ name: string; bytes: Buffer }>> {
  const zip = await JSZip.loadAsync(buffer);
  const entries = await Promise.all(
    Object.values(zip.files)
      .filter((entry) => !entry.dir)
      .map(async (entry) => ({ name: entry.name, bytes: await entry.async('nodebuffer') })),
  );
  return entries.sort((left, right) => (left.name < right.name ? -1 : left.name > right.name ? 1 : 0));
}
function assertSameXlsxContent(actual: Array<{ name: string; bytes: Buffer }>, expected: Array<{ name: string; bytes: Buffer }>, label: string) {
  assert.deepEqual(actual.map((entry) => entry.name), expected.map((entry) => entry.name), `${label}: ZIP 非目录 entry 名称集合必须一致`);
  for (let index = 0; index < expected.length; index += 1) {
    assert.equal(actual[index]!.bytes.equals(expected[index]!.bytes), true, `${label}: entry ${expected[index]!.name} 内容字节必须一致`);
  }
}
test('billing decimal ROUND_HALF_UP 对称且 0/1/2 位定点正确', () => {
  assert.equal(formatD(roundD(parseDec('300.80'), 0), 0), '301');
  assert.equal(formatD(roundD(parseDec('2.5'), 0), 0), '3');
  assert.equal(formatD(roundD(parseDec('-2.5'), 0), 0), '-3');
  assert.equal(formatD(roundD(parseDec('3247.11976'), 2), 2), '3247.12');
});

test('billing 受控基线/吨天分段/待定价补价/确认/公开隔离/更正幂等主流程', async () => {
  setBillingClockForTests(() => new Date('2027-03-01T04:00:00.000Z'));
  const c = await accountFixture();
  try {
    await c.db.run(`INSERT INTO master_owners(code,name,active,created_at,updated_at) VALUES('SYN-O1','合成货主一',1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3))`);
    await c.db.run(`INSERT INTO master_warehouses(code,name,active,created_at,updated_at) VALUES('SYN-W1','合成一仓',1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3))`);
    await c.db.run(`INSERT INTO master_product_categories(code,name,active,created_at,updated_at) VALUES('SYN-C1','合成品类',1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3))`);
    await c.db.run(`INSERT INTO master_products(code,owner_code,name,model,category_code,inventory_eligible,active,created_at,updated_at) VALUES
      ('SYN-P1','SYN-O1','合成商品甲','M1','SYN-C1',1,1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3)),
      ('SYN-P2','SYN-O1','合成商品乙','M2','SYN-C1',1,1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3))`);
    const base = await write(c.web, 'post', '/billing/opening-baselines', {
      ownerCode: 'SYN-O1', warehouseCode: 'SYN-W1', effectiveFrom: '2027-01-01', sourceDescription: '合成期初声明',
      lines: [{ productCode: 'SYN-P1', packages: 100, weightTonnes: '10.0000' }, { productCode: 'SYN-P2', packages: 50, weightTonnes: '5.0000' }],
    }, key()).expect(200);
    assert.equal(base.body.data.status, 'draft');
    assert.equal(base.body.data.reference.available, true);
    const baselineId = base.body.data.id as string;
    const missingReason = await write(c.web, 'post', `/billing/opening-baselines/${baselineId}/confirm`, { revision: 0 }, key()).expect(422);
    assert.equal(missingReason.body.code, 'BILLING_BASELINE_DIFFERENCE_REASON_REQUIRED');
    const confirmed = await write(c.web, 'post', `/billing/opening-baselines/${baselineId}/confirm`,
      { revision: 0, differenceReason: '合成期初与当前空账面差异已人工核对' }, key()).expect(200);
    assert.equal(confirmed.body.data.status, 'confirmed');
    assert.ok(confirmed.body.data.confirmedHash);
    for (const [feeType, price, from, to] of [
      ['storage_ton_day', '0.900000', '2027-01-01', '2027-01-15'],
      ['storage_ton_day', '1.000000', '2027-01-16', null],
      ['inbound_handling', '10.000000', '2027-01-01', null],
      ['outbound_handling', '12.000000', '2027-01-01', null],
    ] as const) {
      await write(c.web, 'post', '/billing/price-versions', {
        ownerCode: 'SYN-O1', warehouseCode: null, feeType, unit: '元', unitPrice: price, effectiveFrom: from,
        effectiveTo: to,
      }, key()).expect(200);
    }
    await write(c.web, 'put', '/billing/settings/owners/SYN-O1/warehouses/SYN-W1/months/2027-01',
      { revision: 0, mode: 'ton_day' }, key()).expect(200);
    const pending = await write(c.web, 'post', '/billing/fee-events', {
      ownerCode: 'SYN-O1', warehouseCode: 'SYN-W1', occurredOn: '2027-01-10', name: '合成过磅费',
      reason: '合成过磅服务', method: 'fixed_amount', internalNote: '内部备注哨兵-不可公开', externalNote: '货主可见过磅说明',
    }, key()).expect(200);
    assert.equal(pending.body.data.receivable, null);
    assert.equal(pending.body.data.pricingState, 'pending_price');
    const eventId = pending.body.data.id as string;
    const blocked = await write(c.web, 'post', '/billing/settlement/preview',
      { ownerCode: 'SYN-O1', fromMonth: '2027-01', toMonth: '2027-01' }).expect(200);
    assert.equal(blocked.body.data.canConfirm, false);
    assert.ok(blocked.body.data.anomalies.some((a: any) => a.code === 'BILLING_FEE_PENDING_PRICE'));
    await write(c.web, 'post', `/billing/fee-events/${eventId}/price`,
      { version: 1, receivable: '60.00', reason: '按合成标准补价' }, key()).expect(200);
    const preview = await write(c.web, 'post', '/billing/settlement/preview',
      { ownerCode: 'SYN-O1', fromMonth: '2027-01', toMonth: '2027-01', algorithm: 'tonnage', precision: 2, roundingScope: 'split' }).expect(200);
    const p = preview.body.data;
    assert.equal(p.canConfirm, true, JSON.stringify(p.anomalies));
    assert.equal(p.invoices.length, 1);
    assert.equal(p.totals.finalReceivable, '502.50', JSON.stringify(p.invoices[0].lines));
    assert.ok(p.invoices[0].lines.some((l: any) => l.feeItem === 'storage_ton_day' && l.displayAmount !== '0.00'));
    assert.equal(p.variants.tonnage.algorithm, 'tonnage');
    assert.equal(p.variants.model.algorithm, 'model');
    const confirmInput = { ownerCode: 'SYN-O1', fromMonth: '2027-01', toMonth: '2027-01', algorithm: 'tonnage', precision: 2, roundingScope: 'split', previewDigest: p.previewDigest };
    const confirmKey = key();
    const stale = await write(c.web, 'post', '/billing/invoices/confirm', { ...confirmInput, previewDigest: '0'.repeat(64) }, key()).expect(409);
    assert.equal(stale.body.code, 'BILLING_PREVIEW_STALE');
    const confirmedInvoice = await write(c.web, 'post', '/billing/invoices/confirm', confirmInput, confirmKey).expect(200);
    const inv = confirmedInvoice.body.data.invoices[0];
    assert.equal(inv.finalReceivable, '502.50');
    const replay = await write(c.web, 'post', '/billing/invoices/confirm', confirmInput, confirmKey).expect(200);
    assert.deepEqual(replay.body.data, confirmedInvoice.body.data);
    const detail = await c.web.get(`/api/v1/billing/invoices/${inv.id}`).expect(200);
    assert.equal(detail.body.data.versionChain.length, 1);
    assert.equal(detail.body.data.lines.find((l: any) => l.lineKind === 'surcharge').description, '合成过磅费');
    const pub = await c.web.get(`/api/v1/billing/invoices/${inv.id}/preview`).expect(200);
    const pubText = JSON.stringify(pub.body.data);
    assert.equal(pubText.includes('内部备注哨兵'), false);
    assert.equal(pubText.includes(eventId), false);
    assert.equal(pub.body.data.finalReceivable, '502.50');
    const printSnap = await buildBillingStatementSnapshot(c.db, inv.id);
    assert.equal(printSnap.itemType, 'billing_statement');
    assert.equal(printSnap.targetRef.kind, 'billing_statement');
    assert.ok(printSnap.datasets.some((d) => d.dataset === 'WMS_PRINT_BILLING_HEADER'));
    assert.equal(JSON.stringify(printSnap.datasets).includes('内部备注哨兵'), false);
    const buttons = await c.web.get('/api/v1/print/buttons').expect(200);
    assert.equal(buttons.body.data.items.length, 14);
    assert.ok(buttons.body.data.items.some((item: any) => item.key === 'billing.statement.print'));
    const afterBill = await write(c.web, 'post', '/billing/settlement/preview',
      { ownerCode: 'SYN-O1', fromMonth: '2027-01', toMonth: '2027-01', algorithm: 'tonnage', precision: 2, roundingScope: 'split' }).expect(200);
    assert.equal(afterBill.body.data.canConfirm, false);
    assert.ok(afterBill.body.data.anomalies.some((a: any) => a.code === 'BILLING_RANGE_ALREADY_BILLED'));
    const extra = await write(c.web, 'post', '/billing/fee-events', {
      ownerCode: 'SYN-O1', warehouseCode: 'SYN-W1', occurredOn: '2027-01-20', name: '合成补记', reason: '原期漏记',
      method: 'fixed_amount', receivable: '20.00', externalNote: '补记说明',
    }, key()).expect(200);
    const corrected = await write(c.web, 'post', `/billing/invoices/${inv.id}/correct`,
      { expectedCurrentVersionId: inv.id, reason: '补记原期漏记费用', addEventIds: [extra.body.data.id] }, key()).expect(200);
    assert.equal(corrected.body.data.versionNo, 2);
    assert.equal(corrected.body.data.finalReceivable, '522.50');
    assert.equal(corrected.body.data.previousFinalReceivable, '502.50');
    assert.equal(corrected.body.data.deltaAmount, '20.00');
    const oldPub = await c.web.get(`/api/v1/billing/invoices/${inv.id}/preview`).expect(200);
    assert.equal(oldPub.body.data.finalReceivable, '502.50');
    assert.equal(oldPub.body.data.extras.length, 1);
    assert.equal(corrected.body.data.publicPreview.extras.length, 2);
    const list = await c.web.get('/api/v1/billing/invoices?ownerCode=SYN-O1').expect(200);
    assert.equal(list.body.data.total, 2);
    const newCurrent = corrected.body.data.id;
    const staleCorrect = await write(c.web, 'post', `/billing/invoices/${inv.id}/correct`,
      { expectedCurrentVersionId: inv.id, reason: '旧版重试' }, key()).expect(409);
    assert.equal(staleCorrect.body.code, 'BILLING_INVOICE_NOT_CURRENT');
    const eventAfter = await c.web.get(`/api/v1/billing/fee-events/${extra.body.data.id}`).expect(200);
    assert.equal(eventAfter.body.data.status, 'billed');
    assert.equal(eventAfter.body.data.billedInvoice.versionNo, 2);
    const log = await c.web.get('/api/v1/billing/change-log?ownerCode=SYN-O1').expect(200);
    assert.ok(log.body.data.items.length >= 5);
    assert.ok(newCurrent);
  } finally {
    setBillingClockForTests(null);
    await c.dispose();
  }
});

test('billing 公式 Excel 导出：可无损投影的吨位版账单经受控 v1.1.0 模板直出并绑定审计', async () => {
  setBillingClockForTests(() => new Date('2027-03-01T04:00:00.000Z'));
  const c = await accountFixture();
  try {
    await c.db.run(`INSERT INTO master_owners(code,name,active,created_at,updated_at) VALUES('SYN-O2','合成货主二',1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3))`);
    await c.db.run(`INSERT INTO master_warehouses(code,name,active,created_at,updated_at) VALUES('SYN-W2','合成二仓',1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3))`);
    await c.db.run(`INSERT INTO master_product_categories(code,name,active,created_at,updated_at) VALUES('SYN-C2','合成品类二',1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3))`);
    await c.db.run(`INSERT INTO master_products(code,owner_code,name,model,category_code,inventory_eligible,active,created_at,updated_at) VALUES
      ('SYN-P3','SYN-O2','合成商品丙','M3','SYN-C2',1,1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3))`);
    const base = await write(c.web, 'post', '/billing/opening-baselines', {
      ownerCode: 'SYN-O2', warehouseCode: 'SYN-W2', effectiveFrom: '2027-01-01', sourceDescription: '合成期初声明',
      lines: [{ productCode: 'SYN-P3', packages: 100, weightTonnes: '10.0000' }],
    }, key()).expect(200);
    await write(c.web, 'post', `/billing/opening-baselines/${base.body.data.id}/confirm`,
      { revision: 0, differenceReason: '合成差异说明' }, key()).expect(200);
    await write(c.web, 'post', '/billing/price-versions', { ownerCode: 'SYN-O2', warehouseCode: null,
      feeType: 'storage_ton_day', unit: '元', unitPrice: '1.200000', effectiveFrom: '2027-01-01' }, key()).expect(200);
    await write(c.web, 'put', '/billing/settings/owners/SYN-O2/warehouses/SYN-W2/months/2027-01',
      { revision: 0, mode: 'ton_day' }, key()).expect(200);
    const preview = await write(c.web, 'post', '/billing/settlement/preview',
      { ownerCode: 'SYN-O2', fromMonth: '2027-01', toMonth: '2027-01', algorithm: 'tonnage', precision: 2, roundingScope: 'split' }).expect(200);
    assert.equal(preview.body.data.totals.finalReceivable, '372.00');
    const confirmed = await write(c.web, 'post', '/billing/invoices/confirm', {
      ownerCode: 'SYN-O2', fromMonth: '2027-01', toMonth: '2027-01', algorithm: 'tonnage', precision: 2, roundingScope: 'split',
      previewDigest: preview.body.data.previewDigest,
    }, key()).expect(200);
    const invId = confirmed.body.data.invoices[0].id as string;
    const exported = await exportInvoiceExcel(c.db, invId, { username: 'owner', role: 'admin', channel: 'web', traceId: 'excel-test' } as any);
    assert.equal(exported.fileName, `billing-invoice-${confirmed.body.data.invoices[0].invoiceNo}-v1.xlsx`);
    assert.equal(exported.buffer.subarray(0, 2).toString(), 'PK');
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(exported.buffer.buffer.slice(exported.buffer.byteOffset, exported.buffer.byteOffset + exported.buffer.byteLength) as ArrayBuffer);
    assert.ok(wb.worksheets.length >= 8, `expected v1.1 worksheets, got ${wb.worksheets.length}`);
    const snapshot = await c.db.get('SELECT template_excel_key AS k,template_excel_version AS v FROM billing_invoice_snapshots WHERE invoice_id=?', [invId]);
    assert.equal(snapshot?.k, 'billing-check-standard-monthly');
    assert.equal(snapshot?.v, '1.1.0');
    const auditRow = await c.db.get("SELECT after_json FROM operation_log WHERE action='billing.invoice.excel_export' AND target_id=? ORDER BY id DESC LIMIT 1", [invId]);
    assert.ok(auditRow && String(auditRow.after_json).includes('templateSha256'));
    const again = await exportInvoiceExcel(c.db, invId, { username: 'owner', role: 'admin', channel: 'web', traceId: 'excel-test-2' } as any);
    // ZIP 容器带 DOS 2 秒精度时间戳，跨秒边界时整文件 Buffer 不可比；改比解包后全部非目录 entry 的名称+内容字节。
    const firstEntries = await unpackXlsxContent(exported.buffer);
    const againEntries = await unpackXlsxContent(again.buffer);
    assert.ok(firstEntries.length > 0);
    for (const required of ['[Content_Types].xml', 'xl/workbook.xml', 'xl/worksheets/sheet1.xml']) {
      assert.ok(firstEntries.some((entry) => entry.name === required), `缺少 XLSX entry: ${required}`);
    }
    assertSameXlsxContent(againEntries, firstEntries, '同版本重复导出');
    // 负控：仅篡改一个内部 entry 的 1 个字节仍必须被判失败，证明内容级断言未放宽。
    const tampered = againEntries.map((entry) => ({ name: entry.name, bytes: Buffer.from(entry.bytes) }));
    const target = tampered.find((entry) => entry.name === 'xl/workbook.xml')!;
    target.bytes[0] = target.bytes[0]! ^ 0xff;
    assert.throws(() => assertSameXlsxContent(tampered, firstEntries, '内容差异负控'), /entry xl\/workbook\.xml 内容字节必须一致/);
    assert.throws(() => assertSameXlsxContent(tampered.slice(1), firstEntries, 'entry 缺失负控'), /ZIP 非目录 entry 名称集合必须一致/);
  } finally {
    setBillingClockForTests(null);
    await c.dispose();
  }
});
