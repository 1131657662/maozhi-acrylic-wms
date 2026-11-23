import { test } from 'node:test';
import assert from 'node:assert/strict';
import { numberingFixture } from './numbering-fixture.ts';
import { seedListEvidence } from '../../../scripts/e2e-list-fixtures.ts';

test('单据查询按字面前缀、完整账号和上海时间边界取交集', async () => {
  const { db, web, dispose } = await numberingFixture();
  try {
    await seedListEvidence(db, 5);
    await db.run("UPDATE inbound_receipts SET delivery_no='SH!%_01',vehicle_no='VH!%_12' WHERE id='WL-R000001'");
    await db.run("UPDATE inbound_receipts SET delivery_no='SH!ZZ01',vehicle_no='VH!ZZ12' WHERE id='WL-R000002'");
    async function ids(input: Record<string, string>) {
      const r = await web.get('/api/v1/web/lists/inbound').query(input).expect(200);
      return r.body.data.items.map((row: { id: string }) => row.id);
    }
    const one = ['WL-R000001'];
    assert.deepEqual(await ids({ deliveryNo: ' SH!%_ ' }), one);
    assert.deepEqual(await ids({ vehicleNo: 'VH!%_' }), one);
    assert.deepEqual(await ids({ deliveryNo: '%_01' }), []);
    assert.deepEqual(await ids({ createdBy: 'own' }), []);
    const common = {
      keyword: 'WL-RK-',
      supplier: 'DEMO-SUPPLIER',
      quickStatus: 'pending',
      deliveryNo: 'SH!%_',
      createdBy: 'owner',
    };
    assert.deepEqual(await ids({ ...common, from: '2026-11-02T00:00:00+08:00' }), one);
    assert.deepEqual(await ids({ ...common, to: '2026-11-01T23:59:59.999+08:00' }), []);
    assert.deepEqual(await ids({ ...common, status: 'voided' }), []);
    assert.deepEqual(await ids({ ...common, postingState: 'legacy' }), []);
    assert.deepEqual(await ids({ ...common, productCodes: 'WL-P000001' }), one);
    for (const [id, actor, result] of [
      ['WL-O000001', 'wrong', 'failed'],
      ['WL-O000001', 'first', null],
      ['WL-O000001', 'later', 'success'],
      ['WL-O000002', 'other', 'success'],
    ] as const) {
      await db.run(
        "INSERT INTO operation_log(action,target_id,actor,result,trace_id,before_json,after_json,created_at) VALUES('outbound.plan.create',?,?,?,'test-filter','{}','{}',UTC_TIMESTAMP(3))",
        [id, actor, result],
      );
    }
    for (const [creator, count] of [
      ['first', 1],
      ['later', 0],
      ['wrong', 0],
      ['fir', 0],
    ] as const) {
      const response = await web
        .get('/api/v1/web/lists/outbound')
        .query({ createdBy: creator, vehicle: '000001' })
        .expect(200);
      assert.equal(response.body.data.total, count);
      if (count) assert.equal(response.body.data.items[0].createdBy, 'first');
    }
  } finally {
    await dispose();
  }
});
