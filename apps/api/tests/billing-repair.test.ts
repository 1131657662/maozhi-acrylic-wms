import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import ExcelJS from 'exceljs';
import { catalogRequiredFields, type PrintButtonKey } from '@wms/contracts';
import { accountFixture, accountOrigin, loginWeb } from './account-fixture.ts';
import { setBillingClockForTests } from '../src/features/billing/clock.ts';
import { exportInvoiceExcel } from '../src/features/billing/excel/export.ts';
import { createTemplate, publishTemplate } from '../src/features/print/templates.ts';
import { createJob } from '../src/features/print/jobs.ts';

function key() { return randomUUID(); }
function write(agent: any, method: 'post' | 'put' | 'patch', route: string, body: unknown, idem?: string) {
  const req = agent[method](`/api/v1${route}`).set('Origin', accountOrigin).send(body);
  if (idem) req.set('Idempotency-Key', idem);
  return req;
}
async function seedOwner(c: any, owner: string, warehouses: string[], product: string) {
  await c.db.run(`INSERT INTO master_owners(code,name,active,created_at,updated_at) VALUES(?,?,1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3))`, [owner, `${owner}合成货主`]);
  for (const wh of warehouses) await c.db.run(`INSERT INTO master_warehouses(code,name,active,created_at,updated_at) VALUES(?,?,1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3))`, [wh, `${wh}合成仓`]);
  await c.db.run(`INSERT INTO master_products(code,owner_code,name,model,active,created_at,updated_at) VALUES(?,?,?,'RM',1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3))`, [product, owner, `${product}合成商品`]);
  return (await c.db.get('SELECT id FROM master_products WHERE code=?', [product]))!.id as string;
}
async function baseline(c: any, owner: string, wh: string, lines: Array<{ productCode: string; packages: number; weightTonnes: string }>) {
  const created = await write(c.web, 'post', '/billing/opening-baselines', { ownerCode: owner, warehouseCode: wh,
    effectiveFrom: '2027-01-01', sourceDescription: '合成修复验证期初', lines }, key()).expect(200);
  await write(c.web, 'post', `/billing/opening-baselines/${created.body.data.id}/confirm`,
    { revision: 0, differenceReason: '合成期初差异已核对' }, key()).expect(200);
}
async function price(c: any, owner: string, feeType: string, unitPrice: string) {
  await write(c.web, 'post', '/billing/price-versions', { ownerCode: owner, warehouseCode: null, feeType, unit: '元',
    unitPrice, effectiveFrom: '2027-01-01' }, key()).expect(200);
}
async function rule(c: any, owner: string, wh: string) {
  await write(c.web, 'put', `/billing/settings/owners/${owner}/warehouses/${wh}/months/2027-01`, { revision: 0, mode: 'ton_day' }, key()).expect(200);
}
async function addOutbound(c: any, owner: string, wh: string, date: string, product: { code: string; id: string; name: string },
  tonnes: number, container: { no: string; type: 'large' | 'small' } | null, n: number) {
  const oid = `syn-r-o-${n}`, olid = `syn-r-ol-${n}`, tid = randomUUID(), sid = randomUUID(), opid = randomUUID();
  await c.db.run(`INSERT INTO inventory_operations(id,operation_type,target_id,reason,actor,created_at) VALUES(?,'outbound.confirm',?,'合成修复验证出库','owner',UTC_TIMESTAMP(3))`, [opid, oid]);
  await c.db.run(`INSERT INTO outbound_orders(id,order_no,owner_code,warehouse_code,vehicle_no,status,revision,created_at,source_del_flag,business_date) VALUES(?,?,?,?,'合成修复车牌','confirmed',0,UTC_TIMESTAMP(3),0,?)`, [oid, `SYN-R-OUT-${n}`, owner, wh, date]);
  await c.db.run(`INSERT INTO outbound_lines(id,order_id,owner_code,product_code,product_id,product_name,planned_packages,planned_weight_tonnes,source_del_flag,measure_mode,line_position) VALUES(?,?,?,?,?,?,?,?,0,'package_tonne',0)`, [olid, oid, owner, product.code, product.id, product.name, Math.max(1, Math.round(tonnes * 10)), tonnes.toFixed(4)]);
  await c.db.run(`INSERT INTO outbound_trips(id,order_id,trip_no,status,vehicle_no,business_date,opened_by,opened_at,closed_by,closed_at,container_no,container_type) VALUES(?,?,1,'confirmed','合成修复车牌',?,'owner',UTC_TIMESTAMP(3),'owner',UTC_TIMESTAMP(3),?,?)`, [tid, oid, date, container?.no ?? null, container?.type ?? null]);
  await c.db.run(`INSERT INTO outbound_shipments(id,order_id,trip_id,seq,vehicle_no,shipped_at,business_date,operator,operation_id) VALUES(?,?,?,1,'合成修复车牌',UTC_TIMESTAMP(3),?,'owner',?)`, [sid, oid, tid, date, opid]);
  await c.db.run(`INSERT INTO outbound_shipment_lines(shipment_id,order_line_id,line_disposition,packages,weight_grams) VALUES(?,?,'shipped',?,?)`, [sid, olid, Math.max(1, Math.round(tonnes * 10)), Math.round(tonnes * 1e6)]);
}
function pdfFixture(): Buffer {
  return Buffer.from('%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 200]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n', 'latin1');
}
function fakeJimu(): any {
  return {
    configured: { exportBaseUrl: true, apiToken: true }, readerConfigured: true,
    inspectReport: async (reportId: string) => ({ reportId, fields: [...catalogRequiredFields('billing.statement.print' as PrintButtonKey)], paper: 'A4', imageDependencyHash: null }),
    exportReport: async () => ({ bytes: pdfFixture(), contentType: 'application/pdf' }),
    health: async () => ({ bytes: pdfFixture(), contentType: 'application/pdf' }),
  };
}

test('并发确认同一范围：先到 200、败者稳定 409 并定位原 invoiceId/invoiceNo，只生成一张有效单', async () => {
  setBillingClockForTests(() => new Date('2027-03-01T04:00:00.000Z'));
  const c = await accountFixture();
  try {
    const owner = 'SYN-RP1', wh = 'SYN-RW1', product = 'SYN-RG1';
    await seedOwner(c, owner, [wh], product);
    await baseline(c, owner, wh, [{ productCode: product, packages: 100, weightTonnes: '1.0000' }]);
    await price(c, owner, 'storage_ton_day', '1.000000');
    await rule(c, owner, wh);
    await write(c.web, 'post', '/billing/fee-events', { ownerCode: owner, warehouseCode: wh, occurredOn: '2027-01-15',
      name: '合成打印附加费', reason: '打印模板 EXTRA 数据合同验证', method: 'fixed_amount', receivable: '10.00',
      externalNote: '货主可见附加费说明' }, key()).expect(200);
    const pv = await write(c.web, 'post', '/billing/settlement/preview', { ownerCode: owner, fromMonth: '2027-01', toMonth: '2027-01', algorithm: 'tonnage', precision: 2, roundingScope: 'split' }).expect(200);
    assert.equal(pv.body.data.canConfirm, true, JSON.stringify(pv.body.data.anomalies));
    const body = { ownerCode: owner, fromMonth: '2027-01', toMonth: '2027-01', algorithm: 'tonnage', precision: 2, roundingScope: 'split', previewDigest: pv.body.data.previewDigest };
    const second = await loginWeb(c.app, 'owner', 'test-only-password');
    const responses = await Promise.all([
      write(c.web, 'post', '/billing/invoices/confirm', body, key()),
      write(second, 'post', '/billing/invoices/confirm', body, key()),
    ]);
    const statuses = responses.map((r: any) => r.status).sort();
    assert.deepEqual(statuses, [200, 409]);
    const winner = responses.find((r: any) => r.status === 200)!;
    const loser = responses.find((r: any) => r.status === 409)!;
    assert.equal(loser.body.code, 'BILLING_RANGE_ALREADY_BILLED');
    assert.equal(loser.body.data.invoiceId, winner.body.data.invoices[0].id);
    assert.equal(loser.body.data.invoiceNo, winner.body.data.invoices[0].invoiceNo);
    assert.equal(Number((await c.db.get('SELECT COUNT(*) AS n FROM billing_invoices WHERE owner_code=?', [owner]))?.n), 1);
  } finally { setBillingClockForTests(null); await c.dispose(); }
});

test('分仓更正仅检查本单仓库范围：兄弟仓费用单不阻断，原单转 superseded、新版本生效', async () => {
  setBillingClockForTests(() => new Date('2027-03-01T04:00:00.000Z'));
  const c = await accountFixture();
  try {
    const owner = 'SYN-RP2', a = 'SYN-RW2A', b = 'SYN-RW2B', product = 'SYN-RG2';
    await seedOwner(c, owner, [a, b], product);
    await baseline(c, owner, a, [{ productCode: product, packages: 100, weightTonnes: '1.0000' }]);
    await baseline(c, owner, b, [{ productCode: product, packages: 200, weightTonnes: '2.0000' }]);
    await price(c, owner, 'storage_ton_day', '1.000000');
    await rule(c, owner, a);
    await rule(c, owner, b);
    const pv = await write(c.web, 'post', '/billing/settlement/preview', { ownerCode: owner, fromMonth: '2027-01', toMonth: '2027-01', algorithm: 'tonnage', precision: 2, roundingScope: 'split' }).expect(200);
    assert.equal(pv.body.data.canConfirm, true, JSON.stringify(pv.body.data.anomalies));
    assert.equal(pv.body.data.invoices.length, 2);
    const confirmed = await write(c.web, 'post', '/billing/invoices/confirm', {
      ownerCode: owner, fromMonth: '2027-01', toMonth: '2027-01', algorithm: 'tonnage', precision: 2, roundingScope: 'split',
      previewDigest: pv.body.data.previewDigest,
    }, key()).expect(200);
    const invA = confirmed.body.data.invoices.find((i: any) => i.warehouseCodes.length === 1 && i.warehouseCodes[0] === a);
    const invB = confirmed.body.data.invoices.find((i: any) => i.warehouseCodes.length === 1 && i.warehouseCodes[0] === b);
    assert.ok(invA && invB);
    const corrected = await write(c.web, 'post', `/billing/invoices/${invA.id}/correct`,
      { expectedCurrentVersionId: invA.id, reason: '分仓单 A 合成更正（兄弟仓 B 不应阻断）', addEventIds: [] }, key()).expect(200);
    assert.equal(corrected.body.data.versionNo, 2);
    assert.equal(corrected.body.data.status, 'confirmed');
    assert.deepEqual(corrected.body.data.warehouseCodes, [a]);
    assert.equal(corrected.body.data.finalReceivable, '31.00');
    const sibling = await c.web.get(`/api/v1/billing/invoices/${invB.id}`).expect(200);
    assert.equal(sibling.body.data.status, 'confirmed');
    assert.equal(sibling.body.data.versionNo, 1);
    assert.equal(sibling.body.data.finalReceivable, '62.00');
    const old = await c.web.get(`/api/v1/billing/invoices/${invA.id}`).expect(200);
    assert.equal(old.body.data.status, 'superseded');
    const list = await c.web.get(`/api/v1/billing/invoices?ownerCode=${owner}`).expect(200);
    assert.equal(list.body.data.total, 3);
  } finally { setBillingClockForTests(null); await c.dispose(); }
});

test('含空格合法柜号导出 v1.1.0：规范化核对键 + 原始业务柜号保留，冻结 JSON 可被模板校验并生成 xlsx', async () => {
  setBillingClockForTests(() => new Date('2027-03-01T04:00:00.000Z'));
  const c = await accountFixture();
  try {
    const owner = 'SYN-RP3', wh = 'SYN-RW3', product = 'SYN-RG3';
    const productId = await seedOwner(c, owner, [wh], product);
    await baseline(c, owner, wh, [{ productCode: product, packages: 10, weightTonnes: '1.0000' }]);
    await price(c, owner, 'storage_ton_day', '0.010000');
    await price(c, owner, 'container_large', '100.00');
    await rule(c, owner, wh);
    await write(c.web, 'put', `/billing/settings/owners/${owner}`, { revision: 0, defaultAlgorithm: 'tonnage', precision: 2,
      roundingScope: 'split', containerPricingMode: 'uniform', warehousePriorities: [{ warehouseCode: wh, priorityNo: 1 }] }, key()).expect(200);
    await addOutbound(c, owner, wh, '2027-01-10', { code: product, id: productId, name: `${product}合成商品` }, 1, { no: 'MSCU 1234567', type: 'large' }, 1);
    const pv = await write(c.web, 'post', '/billing/settlement/preview', { ownerCode: owner, fromMonth: '2027-01', toMonth: '2027-01', algorithm: 'tonnage', precision: 2, roundingScope: 'split' }).expect(200);
    assert.equal(pv.body.data.canConfirm, true, JSON.stringify(pv.body.data.anomalies));
    assert.equal(pv.body.data.totals.finalReceivable, '100.31');
    const confirmed = await write(c.web, 'post', '/billing/invoices/confirm', { ownerCode: owner, fromMonth: '2027-01', toMonth: '2027-01',
      algorithm: 'tonnage', precision: 2, roundingScope: 'split', previewDigest: pv.body.data.previewDigest }, key()).expect(200);
    const invId = confirmed.body.data.invoices[0].id as string;
    const pub = await c.web.get(`/api/v1/billing/invoices/${invId}/preview`).expect(200);
    assert.equal(pub.body.data.details.containerDetails[0].normalizedContainerNo, 'MSCU 1234567');
    assert.equal(pub.body.data.details.containerDetails[0].businessContainerNo, 'MSCU 1234567');
    const exported = await exportInvoiceExcel(c.db, invId, { username: 'owner', role: 'admin', channel: 'web', traceId: 'spaced-container' } as any);
    const outDir = path.resolve('.local/evidence/billing-repair');
    mkdirSync(outDir, { recursive: true });
    writeFileSync(path.join(outDir, 'spaced-container.xlsx'), exported.buffer);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(exported.buffer.buffer.slice(exported.buffer.byteOffset, exported.buffer.byteOffset + exported.buffer.byteLength) as ArrayBuffer);
    const sheet = wb.getWorksheet('装柜核对');
    assert.ok(sheet, '必须存在装柜核对工作表');
    const texts: string[] = [];
    sheet!.eachRow((row) => row.eachCell((cell) => { if (cell.value != null) texts.push(String((cell.value as any).result ?? cell.value)); }));
    assert.ok(texts.includes('MSCU1234567'), `装柜核对应输出规范化核对键：${texts.slice(0, 30).join('|')}`);
    assert.ok(texts.some((text) => text.includes('业务柜号：MSCU 1234567')), '必须在受控 note 保留原始业务柜号（含空格）');
    const frozenText = JSON.stringify({ normalizedContainerNo: texts.find((t) => t === 'MSCU1234567'), note: texts.find((t) => t.includes('业务柜号：MSCU 1234567')) });
    writeFileSync(path.join(outDir, 'spaced-container-frozen-summary.json'), JSON.stringify({ frozenText, file: 'spaced-container.xlsx' }, null, 2));
  } finally { setBillingClockForTests(null); await c.dispose(); }
});

test('真实 DB 创建 billing_statement 打印任务：064 CHECK 允许子项类型、绑定已确认 invoiceId 与公开快照数据集', async () => {
  setBillingClockForTests(() => new Date('2027-03-01T04:00:00.000Z'));
  const c = await accountFixture();
  try {
    const owner = 'SYN-RP4', wh = 'SYN-RW4', product = 'SYN-RG4';
    await seedOwner(c, owner, [wh], product);
    await baseline(c, owner, wh, [{ productCode: product, packages: 50, weightTonnes: '1.0000' }]);
    await price(c, owner, 'storage_ton_day', '1.000000');
    await rule(c, owner, wh);
    await write(c.web, 'post', '/billing/fee-events', { ownerCode: owner, warehouseCode: wh, occurredOn: '2027-01-15',
      name: '合成打印附加费', reason: '打印模板 EXTRA 数据合同验证', method: 'fixed_amount', receivable: '10.00',
      externalNote: '货主可见附加费说明' }, key()).expect(200);
    const pv = await write(c.web, 'post', '/billing/settlement/preview', { ownerCode: owner, fromMonth: '2027-01', toMonth: '2027-01', algorithm: 'tonnage', precision: 2, roundingScope: 'split' }).expect(200);
    const confirmed = await write(c.web, 'post', '/billing/invoices/confirm', { ownerCode: owner, fromMonth: '2027-01', toMonth: '2027-01', algorithm: 'tonnage', precision: 2, roundingScope: 'split', previewDigest: pv.body.data.previewDigest }, key()).expect(200);
    const invoiceId = confirmed.body.data.invoices[0].id as string;
    const actor = { username: 'owner', role: 'admin', channel: 'web', traceId: 'repair-print-test' } as any;
    const jimu = fakeJimu();
    const created = await createTemplate(c.db, { name: '合成计费账单发布模板', buttonKey: 'billing.statement.print', ownerCode: null, reportId: '1294000000000000001', outputFormat: 'pdf', paper: 'A4' }, actor);
    const published = await publishTemplate(c.db, jimu, String(created.id), actor, 5000);
    assert.ok(published.version >= 1);
    const filesRoot = path.resolve('.local/print-test-files', `billing-repair-${randomUUID()}`);
    const outcome: any = await createJob(c.db, { jobType: 'billing_statement', buttonKey: 'billing.statement.print',
      templateId: created.id, invoiceId, format: 'pdf', options: { copies: 1 } }, key(), actor, { jimu, filesRoot });
    assert.equal(outcome.kind, 'accepted');
    assert.equal(outcome.accepted.async, true);
    const item = await c.db.get("SELECT i.item_type,i.target_label,j.job_type,j.button_key,j.format FROM print_job_items i JOIN print_jobs j ON j.id=i.job_id WHERE j.id=?", [outcome.accepted.jobId]);
    assert.equal(item?.item_type, 'billing_statement');
    assert.equal(item?.job_type, 'billing_statement');
    assert.equal(item?.button_key, 'billing.statement.print');
    assert.equal(item?.format, 'pdf');
    assert.match(String(item?.target_label), /V1$/);
    const datasets = await c.db.all('SELECT DISTINCT dataset FROM print_job_snapshots WHERE job_id=?', [outcome.accepted.jobId]);
    const names = datasets.map((row) => String(row.dataset));
    for (const dataset of ['WMS_PRINT_BILLING_HEADER','WMS_PRINT_BILLING_SUMMARY','WMS_PRINT_BILLING_DETAIL','WMS_PRINT_BILLING_EXTRA','WMS_PRINT_BILLING_WAREHOUSES','WMS_PRINT_PUBLIC']) assert.ok(names.includes(dataset), `${dataset} 必须冻结入库`);
  } finally { setBillingClockForTests(null); await c.dispose(); }
});
