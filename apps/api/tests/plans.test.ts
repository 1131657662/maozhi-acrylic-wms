import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { fixture, actor, fact } from './fixture.ts';
import { createOutboundPlan, editOutboundPlan } from '../src/features/outbound/plans.ts';
import { createBatch } from '../src/features/batches/service.ts';
import { createMasterItem } from '../src/features/master-data/service.ts';
import { recordFact } from '../src/features/scan/service.ts';

const origin = 'http://127.0.0.1:5173';

const plan = {
  orderNo: 'OUT-TEST-001',
  customerCode: 'DEMO-CUST-1',
  ownerCode: 'DEMO-SUPPLIER',
  warehouseCode: 'DEMO-WH',
  vehicleNo: '测试车辆',
  lines: [{ productCode: 'ACR-032', plannedPackages: 1, plannedWeightGrams: 302500 }],
};
test('待扫码计划可修改且不预占库存；重复创建请求幂等', async () => {
  const { db, dispose } = await fixture();
  try {
    const key = randomUUID();
    const created = await createOutboundPlan(db, plan, key, actor);
    assert.deepEqual(await createOutboundPlan(db, plan, key, actor), created);
    const edited = await editOutboundPlan(
      db,
      created.id,
      {
        revision: created.revision,
        digest: created.digest,
        plan: { vehicleNo: '已更新车辆', memo: '仅改表头' },
      },
      randomUUID(),
      actor,
    );
    assert.equal(edited.vehicleNo, '已更新车辆');
    assert.equal(edited.revision, created.revision + 1);
    assert.deepEqual(edited.lines, created.lines);
    assert.equal(edited.memo, '仅改表头');
    assert.equal((await db.get('SELECT packages FROM stock_aggregate WHERE product_code=?', ['ACR-032']))?.packages, 6);
  } finally {
    await dispose();
  }
});
test('计划有扫码事实后仍可修改车号备注，但明细不可编辑', async () => {
  const { db, dispose } = await fixture();
  try {
    const created = await createOutboundPlan(db, plan, randomUUID(), actor);
    const withFact = await recordFact(db, { planId: created.id, fact: fact(), actor });
    const edited = await editOutboundPlan(
      db,
      created.id,
      {
        revision: withFact.revision,
        digest: withFact.digest,
        plan: { vehicleNo: '已扫后修改' },
      },
      randomUUID(),
      actor,
    );
    assert.deepEqual(edited.facts, withFact.facts);
    assert.deepEqual(edited.lines, withFact.lines);
    await assert.rejects(
      editOutboundPlan(
        db,
        created.id,
        {
          revision: edited.revision,
          digest: edited.digest,
          plan: { ...plan, lines: [] },
        },
        randomUUID(),
        actor,
      ),
      { code: 'PLAN_LINES_IMMUTABLE' },
    );
    assert.equal((await db.all('SELECT * FROM scan_facts WHERE plan_id=?', [created.id])).length, 1);
  } finally {
    await dispose();
  }
});

test('P3-3a 完整明细格式换商品 422 LINE_PRODUCT_NOT_EDITABLE 零写入；删行/改数量仍 409', async () => {
  const { db, app, dispose } = await fixture();
  try {
    const product = (await db.get("SELECT id,owner_code FROM master_products WHERE code='ACR-032'"))!;
    const batch = await createBatch(
      db,
      { ownerCode: String(product.owner_code), productId: String(product.id), batchNo: 'B-3A-HTTP-EDIT' },
      actor,
    );
    const other = await createMasterItem(
      db,
      'products',
      { ownerCode: 'DEMO-SUPPLIER', name: '换商品验收商品', model: '规格X' },
      actor,
    );
    const created = await createOutboundPlan(
      db,
      {
        orderNo: 'OUT-3A-HTTP-EDIT',
        customerCode: 'DEMO-CUST-1',
        ownerCode: 'DEMO-SUPPLIER',
        warehouseCode: 'DEMO-WH',
        vehicleNo: '测试车辆 3A-HTTP',
        lines: [
          {
            productCode: 'ACR-032',
            plannedPackages: 2,
            plannedWeightGrams: 500000,
            measureMode: 'piece_weight',
            batchId: batch.id,
            grade: '合格品',
          },
        ],
      },
      randomUUID(),
      actor,
    );
    const lineSelect = `SELECT id,product_code,batch_id,batch_no_snapshot,grade,measure_mode,planned_packages,planned_weight_tonnes
      FROM outbound_lines WHERE order_id=? ORDER BY id`;
    const linesBefore = await db.all(lineSelect, [created.id]);
    const stockBefore = await db.all(
      'SELECT warehouse_code,owner_code,product_code,packages,weight_tonnes FROM stock_aggregate ORDER BY warehouse_code,owner_code,product_code',
    );
    const web = request.agent(app);
    await web
      .post('/api/v1/auth/login')
      .send({ username: 'owner', password: 'test-only-password', channel: 'web' })
      .expect(200);
    const patch = (lines: unknown) =>
      web
        .patch(`/api/v1/outbound/${created.id}`)
        .set('Origin', origin)
        .set('Idempotency-Key', randomUUID())
        .send({ revision: created.revision, digest: created.digest, plan: { vehicleNo: created.vehicleNo, lines } });
    // 完整明细（无 id）格式换商品：明确 422，而不是 409。
    const replaced = await patch([
      { productCode: String(other.code), plannedPackages: 2, plannedWeightGrams: 500000 },
    ]).expect(422);
    assert.equal(replaced.body.code, 'LINE_PRODUCT_NOT_EDITABLE');
    // 文案固定：保存后的计划不能换商品，且不得提示「删除该行后重新添加」（删行同样是 409）。
    assert.equal(replaced.body.message, '出库计划保存后不能更换明细商品');
    assert.doesNotMatch(replaced.body.message, /删除该行|重新添加/);
    // 删行/改计划数量仍保持 409（与 boundary-http 既有用例一致）。
    const quantity = await patch([{ productCode: 'ACR-032', plannedPackages: 3, plannedWeightGrams: 500000 }]).expect(409);
    assert.equal(quantity.body.code, 'PLAN_LINES_IMMUTABLE');
    const deletion = await patch([]).expect(409);
    assert.equal(deletion.body.code, 'PLAN_LINES_IMMUTABLE');
    // 零写入：原批次/等级/计量/数量、库存与 revision 均不变。
    assert.deepEqual(await db.all(lineSelect, [created.id]), linesBefore);
    assert.deepEqual(
      await db.all(
        'SELECT warehouse_code,owner_code,product_code,packages,weight_tonnes FROM stock_aggregate ORDER BY warehouse_code,owner_code,product_code',
      ),
      stockBefore,
    );
    assert.deepEqual(await db.get('SELECT revision FROM outbound_orders WHERE id=?', [created.id]), {
      revision: created.revision,
    });
  } finally {
    await dispose();
  }
});
