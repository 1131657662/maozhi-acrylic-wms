import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import ExcelJS from 'exceljs';
import { accountFixture, accountOrigin, loginWeb } from './account-fixture.ts';
import { setBillingClockForTests } from '../src/features/billing/clock.ts';
import { exportInvoiceExcel } from '../src/features/billing/excel/export.ts';
import { buildBillingStatementSnapshot } from '../src/features/billing/print/projection.ts';

const key = () => randomUUID();
function write(agent: any, method: 'post' | 'put' | 'patch', path: string, body: unknown, idem?: string) {
  const req = agent[method](`/api/v1${path}`).set('Origin', accountOrigin).send(body);
  if (idem) req.set('Idempotency-Key', idem);
  return req;
}
async function setupOwner(c: any, owner: string, whs: string[], product: string, _openingTonnes = '10.0000') {
  await c.db.run(`INSERT INTO master_owners(code,name,active,created_at,updated_at) VALUES(?,?,1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3))`, [owner, `${owner}合成货主`]);
  for (const wh of whs) await c.db.run(`INSERT INTO master_warehouses(code,name,active,created_at,updated_at) VALUES(?,?,1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3))`, [wh, `${wh}合成仓`]);
  await c.db.run(`INSERT INTO master_products(code,owner_code,name,model,active,created_at,updated_at) VALUES(?,?,?,'RV-M',1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3))`, [product, owner, `${product}合成商品`]);
  return String((await c.db.get('SELECT id FROM master_products WHERE code=?', [product]))!.id);
}
async function baseline(c: any, owner: string, wh: string, product: string, tonnes = '10.0000') {
  const created = await write(c.web, 'post', '/billing/opening-baselines', { ownerCode: owner, warehouseCode: wh,
    effectiveFrom: '2027-01-01', sourceDescription: '合成评审回归期初', lines: [{ productCode: product, packages: 100, weightTonnes: tonnes }] }, key()).expect(200);
  await write(c.web, 'post', `/billing/opening-baselines/${created.body.data.id}/confirm`,
    { revision: 0, differenceReason: '合成评审差异已核对' }, key()).expect(200);
  return created.body.data.id as string;
}
async function price(c: any, owner: string, feeType: string, unitPrice: string, effectiveFrom = '2027-01-01', effectiveTo: string | null = null) {
  await write(c.web, 'post', '/billing/price-versions', { ownerCode: owner, warehouseCode: null, feeType, unit: '元', unitPrice,
    effectiveFrom, effectiveTo, ...(unitPrice === '0.000000' ? { zeroPriceReason: '合成零价' } : {}) }, key()).expect(200);
}
async function rule(c: any, owner: string, wh: string, month = '2027-01') {
  await write(c.web, 'put', `/billing/settings/owners/${owner}/warehouses/${wh}/months/${month}`, { revision: 0, mode: 'ton_day' }, key()).expect(200);
}
async function journal(c: any, owner: string, wh: string, product: string, date: string, tonnes: string) {
  await c.db.run(`INSERT INTO stock_journal(owner_code,warehouse_code,product_code,packages_delta,tonnes_delta,created_at,effective_date,effective_date_source,source_del_flag,source_id) VALUES(?,?,?,?,?,UTC_TIMESTAMP(3),?,'business_date',0,?)`,
    [owner, wh, product, 0, tonnes, date, `rv-${randomUUID()}`]);
}
async function addContainerTrip(c: any, owner: string, wh: string, product: { code: string; id: string; name: string }, date: string, containerNo: string, n: number) {
  const oid = `rv-o-${n}`, olid = `rv-ol-${n}`, tid = randomUUID(), sid = randomUUID(), opid = randomUUID();
  await c.db.run(`INSERT INTO inventory_operations(id,operation_type,target_id,reason,actor,created_at) VALUES(?,'outbound.confirm',?,'合成评审出库','owner',UTC_TIMESTAMP(3))`, [opid, oid]);
  await c.db.run(`INSERT INTO outbound_orders(id,order_no,owner_code,warehouse_code,vehicle_no,status,revision,created_at,source_del_flag,business_date) VALUES(?,?,?,?,'合成评审车牌','confirmed',0,UTC_TIMESTAMP(3),0,?)`, [oid, `RV-OUT-${n}`, owner, wh, date]);
  await c.db.run(`INSERT INTO outbound_lines(id,order_id,owner_code,product_code,product_id,product_name,planned_packages,planned_weight_tonnes,source_del_flag,measure_mode,line_position) VALUES(?,?,?,?,?,?,10,1.0000,0,'package_tonne',0)`, [olid, oid, owner, product.code, product.id, product.name]);
  await c.db.run(`INSERT INTO outbound_trips(id,order_id,trip_no,status,vehicle_no,business_date,opened_by,opened_at,closed_by,closed_at,container_no,container_type) VALUES(?,?,1,'confirmed','合成评审车牌',?,'owner',UTC_TIMESTAMP(3),'owner',UTC_TIMESTAMP(3),?,'large')`, [tid, oid, date, containerNo]);
  await c.db.run(`INSERT INTO outbound_shipments(id,order_id,trip_id,seq,vehicle_no,shipped_at,business_date,operator,operation_id) VALUES(?,?,?,1,'合成评审车牌',UTC_TIMESTAMP(3),?,'owner',?)`, [sid, oid, tid, date, opid]);
  await c.db.run(`INSERT INTO outbound_shipment_lines(shipment_id,order_line_id,line_disposition,packages,weight_grams) VALUES(?,?,'shipped',10,1000000)`, [sid, olid]);
  return { orderId: oid, tripId: tid };
}
async function preview(agent: any, owner: string, fromMonth = '2027-01', toMonth = fromMonth, algorithm: 'tonnage' | 'model' = 'tonnage') {
  return write(agent, 'post', '/billing/settlement/preview', { ownerCode: owner, fromMonth, toMonth, algorithm, precision: 2, roundingScope: 'split' }).expect(200);
}
function confirmInput(owner: string, p: any, fromMonth = '2027-01', toMonth = fromMonth) {
  return { ownerCode: owner, fromMonth, toMonth, algorithm: 'tonnage', precision: 2, roundingScope: 'split', previewDigest: p.body.data.previewDigest };
}

test('F-RV-01 同日同商品毛额增减：净增/净减/多行、两算法、日明细、快照、Excel、PDF 投影全部按 Q=E+全部入库', async () => {
  setBillingClockForTests(() => new Date('2027-03-01T04:00:00.000Z'));
  const c = await accountFixture();
  try {
    const owner = 'RV1', wh = 'RV1W', product = 'RV1P';
    await setupOwner(c, owner, [wh], product);
    await baseline(c, owner, wh, product, '0.0000');
    await price(c, owner, 'storage_ton_day', '1.000000');
    await rule(c, owner, wh);
    // 1/30：期初0，入6，出2+2（净增2）→ 期末2，毛额减量4，Q=6（旧净额实现=2）
    await journal(c, owner, wh, product, '2027-01-30', '6.0000');
    await journal(c, owner, wh, product, '2027-01-30', '-2.0000');
    await journal(c, owner, wh, product, '2027-01-30', '-2.0000');
    // 1/31：期初2，入2，出2+2（净减2）→ 期末0，毛额减量4，Q=4（旧实现=0）
    await journal(c, owner, wh, product, '2027-01-31', '2.0000');
    await journal(c, owner, wh, product, '2027-01-31', '-2.0000');
    await journal(c, owner, wh, product, '2027-01-31', '-2.0000');
    const pvT = await preview(c.web, owner, '2027-01', '2027-01', 'tonnage');
    const pvM = await preview(c.web, owner, '2027-01', '2027-01', 'model');
    for (const p of [pvT, pvM]) {
      assert.equal(p.body.data.canConfirm, true, JSON.stringify(p.body.data.anomalies));
      assert.equal(p.body.data.totals.finalReceivable, '10.00');
      assert.equal(p.body.data.selected.lines.find((line: any) => line.lineKind === 'storage_ton_day')?.quantity, '10.0000');
      const rows = p.body.data.selected.details.storageDetails;
      assert.equal(rows.length, 2);
      assert.deepEqual(rows.map((row: any) => [row.date, row.openingTonnes, row.inboundTonnes, row.outboundTonnes, row.closingTonnes, row.billableTonDays, row.amount]), [
        ['2027-01-30', '0.0000', '6.0000', '4.0000', '2.0000', '6.0000', '6.00'],
        ['2027-01-31', '2.0000', '2.0000', '4.0000', '0.0000', '4.0000', '4.00'],
      ]);
    }
    const done = await write(c.web, 'post', '/billing/invoices/confirm', confirmInput(owner, pvT), key()).expect(200);
    const invId = done.body.data.invoices[0].id as string;
    assert.equal(done.body.data.invoices[0].finalReceivable, '10.00');
    const pub = await c.web.get(`/api/v1/billing/invoices/${invId}/preview`).expect(200);
    assert.equal(pub.body.data.finalReceivable, '10.00');
    assert.deepEqual(pub.body.data.details.storageDetails.map((row: any) => [row.date, row.inboundTonnes, row.outboundTonnes, row.closingTonnes, row.billableTonDays, row.amount]), [
      ['2027-01-30', '6.0000', '4.0000', '2.0000', '6.0000', '6.00'],
      ['2027-01-31', '2.0000', '4.0000', '0.0000', '4.0000', '4.00'],
    ]);
    const snapText = JSON.stringify((await c.db.get('SELECT * FROM billing_invoice_snapshots WHERE invoice_id=?', [invId]))!);
    assert.ok(snapText.includes('6.0000') && snapText.includes('4.0000') && snapText.includes('0.0000'));
    const exported = await exportInvoiceExcel(c.db, invId, { username: 'owner', role: 'admin', channel: 'web', traceId: 'rv-gross' } as any);
    assert.equal(exported.buffer.subarray(0, 2).toString(), 'PK');
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(exported.buffer.buffer.slice(exported.buffer.byteOffset, exported.buffer.byteOffset + exported.buffer.byteLength) as ArrayBuffer);
    const numeric: number[] = [];
    for (const ws of wb.worksheets) ws.eachRow((row) => row.eachCell((cell) => {
      const value = cell.value as any;
      const result = value && typeof value === 'object' && 'result' in value ? value.result : value;
      if (typeof result === 'number') numeric.push(result);
    }));
    assert.ok(wb.worksheets.some((ws) => ws.name.includes('型号仓租明细')));
    assert.ok(numeric.includes(10) || numeric.includes(6) || numeric.includes(4), 'Excel 应投影 10/6/4 的仓储吨天结果');
    const printSnap = await buildBillingStatementSnapshot(c.db, invId);
    const detailRows = (printSnap.datasets.find((d) => d.dataset === 'WMS_PRINT_BILLING_DETAIL')?.rows ?? []) as any[];
    const storageRows = detailRows.filter((row) => row['明细类型'] === '仓储吨天费');
    assert.equal(storageRows.length, 2);
    assert.deepEqual(storageRows.map((row) => [row['数量'], row['说明']]), [
      ['6.0000', '期初 0.0000 吨，入库 6.0000 吨，出库 4.0000 吨，期末 2.0000 吨'],
      ['4.0000', '期初 2.0000 吨，入库 2.0000 吨，出库 4.0000 吨，期末 0.0000 吨'],
    ]);
    assert.equal(printSnap.datasets.find((d) => d.dataset === 'WMS_PRINT_BILLING_SUMMARY')?.rows.some((row: any) => row['金额'] === '10.00'), true);
  } finally { setBillingClockForTests(null); await c.dispose(); }
});

test('F-RV-03 柜费有效业务日取最新 date correction.after_date：跨月归集/价格边界 preview、确认、更正回归', async () => {
  setBillingClockForTests(() => new Date('2027-03-01T04:00:00.000Z'));
  const c = await accountFixture();
  try {
    const owner = 'RV3', wh = 'RV3W', product = 'RV3P';
    const productId = await setupOwner(c, owner, [wh], product, '1.0000');
    await baseline(c, owner, wh, product, '1.0000');
    await price(c, owner, 'storage_ton_day', '0.010000');
    await price(c, owner, 'container_large', '100.00', '2027-01-01', '2027-01-31');
    await price(c, owner, 'container_large', '150.00', '2027-02-01', null);
    await rule(c, owner, wh, '2027-01');
    await rule(c, owner, wh, '2027-02');
    await write(c.web, 'put', `/billing/settings/owners/${owner}`, { revision: 0, defaultAlgorithm: 'tonnage', precision: 2,
      roundingScope: 'split', containerPricingMode: 'uniform', warehousePriorities: [{ warehouseCode: wh, priorityNo: 1 }] }, key()).expect(200);
    const trip = await addContainerTrip(c, owner, wh, { code: product, id: productId, name: `${product}合成商品` }, '2027-01-31', 'RV 3101', 1);
    await c.db.run(`INSERT INTO outbound_trip_date_corrections(id,trip_id,order_id,seq,before_date,after_date,reason,actor,created_at) VALUES(?,?,?,1,'2027-01-31','2027-02-05','跨月业务日更正评审回归','owner',UTC_TIMESTAMP(3))`, [randomUUID(), trip.tripId, trip.orderId]);
    const janCharges = await c.web.get(`/api/v1/billing/container-charges?ownerCode=${owner}&fromDate=2027-01-01&toDate=2027-01-31`).expect(200);
    assert.equal(janCharges.body.data.total, 0);
    const febCharges = await c.web.get(`/api/v1/billing/container-charges?ownerCode=${owner}&fromDate=2027-02-01&toDate=2027-02-28`).expect(200);
    assert.equal(febCharges.body.data.total, 1);
    assert.equal(febCharges.body.data.items[0].businessDate, '2027-02-05');
    assert.equal(febCharges.body.data.items[0].unitPrice, '150.000000');
    assert.equal(febCharges.body.data.items[0].amount, '150.00');
    const pvJan = await preview(c.web, owner, '2027-01');
    assert.equal(pvJan.body.data.totals.finalReceivable, '0.31');
    assert.equal(pvJan.body.data.selected.lines.some((line: any) => line.lineKind === 'container_fee'), false);
    const pvFeb = await preview(c.web, owner, '2027-02');
    assert.equal(pvFeb.body.data.canConfirm, true, JSON.stringify(pvFeb.body.data.anomalies));
    assert.equal(pvFeb.body.data.totals.finalReceivable, '150.28');
    const containerLine = pvFeb.body.data.selected.lines.find((line: any) => line.lineKind === 'container_fee');
    assert.equal(containerLine.month, '2027-02');
    assert.equal(containerLine.unitPrice, '150.000000');
    assert.equal(pvFeb.body.data.selected.details.containerDetails[0].businessDate, '2027-02-05');
    const janDone = await write(c.web, 'post', '/billing/invoices/confirm', confirmInput(owner, pvJan, '2027-01'), key()).expect(200);
    assert.equal(janDone.body.data.invoices[0].finalReceivable, '0.31');
    const febDone = await write(c.web, 'post', '/billing/invoices/confirm', confirmInput(owner, pvFeb, '2027-02'), key()).expect(200);
    const febInv = febDone.body.data.invoices[0];
    assert.equal(febInv.finalReceivable, '150.28');
    const corrected = await write(c.web, 'post', `/billing/invoices/${febInv.id}/correct`,
      { expectedCurrentVersionId: febInv.id, reason: '跨月日期更正后柜费更正回归', addEventIds: [] }, key()).expect(200);
    assert.equal(corrected.body.data.versionNo, 2);
    assert.equal(corrected.body.data.finalReceivable, '150.28');
    assert.equal(corrected.body.data.lines.find((line: any) => line.lineKind === 'container_fee').month, '2027-02');
    assert.equal(corrected.body.data.publicPreview.details.containerDetails[0].businessDate, '2027-02-05');
    assert.equal(corrected.body.data.publicPreview.details.containerDetails[0].amount, '150.00');
    assert.equal(corrected.body.data.publicPreview.details.containerDetails[0].businessContainerNo, 'RV 3101');
  } finally { setBillingClockForTests(null); await c.dispose(); }
});

test('F-RV-02 事件改额/转期、收费仓指派、基线确认与出账共用 owner 锁：真实并发仅一方成功', async () => {
  setBillingClockForTests(() => new Date('2027-03-01T04:00:00.000Z'));
  const c = await accountFixture();
  try {
    const second = await loginWeb(c.app, 'owner', 'test-only-password');
    // 1) 事件改额 vs 确认
    {
      const owner = 'RV2A', wh = 'RV2AW', product = 'RV2AP';
      await setupOwner(c, owner, [wh], product, '1.0000');
      await baseline(c, owner, wh, product, '1.0000');
      await price(c, owner, 'storage_ton_day', '1.000000');
      await rule(c, owner, wh);
      const ev = await write(c.web, 'post', '/billing/fee-events', { ownerCode: owner, warehouseCode: wh, occurredOn: '2027-01-10', name: '并发改额费用', reason: '并发改额回归', method: 'fixed_amount', receivable: '10.00' }, key()).expect(200);
      const pv = await preview(c.web, owner);
      assert.equal(pv.body.data.totals.finalReceivable, '41.00');
      const [confirmed, updated] = await Promise.all([
        write(c.web, 'post', '/billing/invoices/confirm', confirmInput(owner, pv), key()),
        write(second, 'patch', `/billing/fee-events/${ev.body.data.id}`, { version: 1, receivable: '20.00', reason: '并发改额' }, key()),
      ]);
      assert.deepEqual([confirmed.status, updated.status].sort(), [200, 409]);
      if (confirmed.status === 200) assert.equal(confirmed.body.data.totalReceivable, '41.00');
      else assert.equal(updated.body.data.receivable, '20.00');
    }
    // 2) 事件转期 vs 确认
    {
      const owner = 'RV2B', wh = 'RV2BW', product = 'RV2BP';
      await setupOwner(c, owner, [wh], product, '1.0000');
      await baseline(c, owner, wh, product, '1.0000');
      await price(c, owner, 'storage_ton_day', '1.000000');
      await rule(c, owner, wh);
      await rule(c, owner, wh, '2027-02');
      const ev = await write(c.web, 'post', '/billing/fee-events', { ownerCode: owner, warehouseCode: wh, occurredOn: '2027-01-10', name: '并发转期费用', reason: '并发转期回归', method: 'fixed_amount', receivable: '10.00' }, key()).expect(200);
      const pv = await preview(c.web, owner);
      const [confirmed, transferred] = await Promise.all([
        write(c.web, 'post', '/billing/invoices/confirm', confirmInput(owner, pv), key()),
        write(second, 'post', `/billing/fee-events/${ev.body.data.id}/transfer`, { version: 1, targetMonth: '2027-02', reason: '并发转期' }, key()),
      ]);
      assert.deepEqual([confirmed.status, transferred.status].sort(), [200, 409]);
      if (transferred.status === 200) {
        assert.equal(transferred.body.data.allocationMonth, '2027-02');
        assert.equal(confirmed.body.code, 'BILLING_PREVIEW_STALE');
      } else {
        assert.equal(confirmed.status, 200);
        assert.equal(transferred.body.code, 'BILLING_FEE_EVENT_BILLED');
      }
    }
    // 3) 收费仓指派 vs 确认
    {
      const owner = 'RV2C', a = 'RV2CW', b = 'RV2CWB', product = 'RV2CP';
      const pid = await setupOwner(c, owner, [a, b], product, '1.0000');
      await baseline(c, owner, a, product, '1.0000');
      await price(c, owner, 'storage_ton_day', '1.000000');
      await price(c, owner, 'container_large', '100.00');
      await rule(c, owner, a);
      await write(c.web, 'put', `/billing/settings/owners/${owner}`, { revision: 0, defaultAlgorithm: 'tonnage', precision: 2,
        roundingScope: 'split', containerPricingMode: 'uniform', warehousePriorities: [{ warehouseCode: a, priorityNo: 1 }] }, key()).expect(200);
      await addContainerTrip(c, owner, a, { code: product, id: pid, name: `${product}合成商品` }, '2027-01-10', 'RV 2101', 31);
      await addContainerTrip(c, owner, b, { code: product, id: pid, name: `${product}合成商品` }, '2027-01-10', 'RV 2101', 32);
      const charges = await c.web.get(`/api/v1/billing/container-charges?ownerCode=${owner}`).expect(200);
      const unit = charges.body.data.items[0];
      const pv = await preview(c.web, owner);
      const [confirmed, assigned] = await Promise.all([
        write(c.web, 'post', '/billing/invoices/confirm', confirmInput(owner, pv), key()),
        write(second, 'post', `/billing/container-charges/${unit.id}/assign-warehouse`, { revision: 0, warehouseCode: b, reason: '并发改派收费仓' }, key()),
      ]);
      assert.deepEqual([confirmed.status, assigned.status].sort(), [200, 409]);
      if (assigned.status === 200) {
        assert.equal(assigned.body.data.chargedWarehouseCode, b);
        assert.equal(confirmed.status, 409);
      } else {
        assert.equal(confirmed.status, 200);
        assert.ok(['BILLING_CONTAINER_OCCUPIED', 'BILLING_REVISION_CONFLICT'].includes(assigned.body.code), assigned.body.code);
      }
    }
    // 4) 基线替换草稿确认 vs 确认出账（旧基线被引用后替换草稿不得再确认）
    {
      const owner = 'RV2D', wh = 'RV2DW', product = 'RV2DP';
      await setupOwner(c, owner, [wh], product, '1.0000');
      const oldId = await baseline(c, owner, wh, product, '1.0000');
      await price(c, owner, 'storage_ton_day', '1.000000');
      await rule(c, owner, wh);
      const draft = await write(c.web, 'post', `/billing/opening-baselines/${oldId}/replace`, { reason: '并发替换基线验证', lines: [{ productCode: product, packages: 200, weightTonnes: '2.0000' }] }, key()).expect(200);
      assert.equal(draft.body.data.status, 'draft');
      const pv = await preview(c.web, owner);
      assert.equal(pv.body.data.totals.finalReceivable, '31.00');
      const [confirmed, baselineConfirmed] = await Promise.all([
        write(c.web, 'post', '/billing/invoices/confirm', confirmInput(owner, pv), key()),
        write(second, 'post', `/billing/opening-baselines/${draft.body.data.id}/confirm`, { revision: 0, differenceReason: '并发替换差异已核对' }, key()),
      ]);
      assert.deepEqual([confirmed.status, baselineConfirmed.status].sort(), [200, 409]);
      if (confirmed.status === 200) assert.equal(confirmed.body.data.totalReceivable, '31.00');
      else assert.equal(baselineConfirmed.status, 200);
    }
  } finally { setBillingClockForTests(null); await c.dispose(); }
});
