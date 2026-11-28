import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { migrateDown, migrateUp } from '../src/db/migrate.ts';
import { dashboardVehicles } from '../src/features/workbench/vehicles.ts';
import { numberingFixture, newReceipt, origin } from './numbering-fixture.ts';
import { fixture } from './fixture.ts';

test('入库可选车号按归一化复用，重试保留原快照、关联和审计', async () => {
  const context = await numberingFixture();
  const { db, web } = context;
  const create = async (vehicleNo?: string, key = randomUUID()) =>
    (
      await web
        .post('/api/v1/inbound')
        .set('origin', origin)
        .set('idempotency-key', key)
        .send({ ...newReceipt(), vehicleNo })
        .expect(200)
    ).body.data;
  const count = async (sql: string) => Number((await db.get(sql))?.total);
  try {
    const original = await count('SELECT COUNT(*) total FROM master_vehicles');
    const key = randomUUID();
    const first = await create('沪 a·92137', key);
    assert.equal(first.vehicleNo, '沪 a·92137');
    assert.deepEqual(await create('沪 a·92137', key), first);
    const reused = await create('沪A92137');
    assert.notEqual(reused.id, first.id);
    assert.equal((await web.get(`/api/v1/inbound/${reused.id}`).expect(200)).body.data.vehicleNo, first.vehicleNo);
    assert.equal(await count('SELECT COUNT(*) total FROM master_vehicles'), original + 1);
    const vehicle = await db.get("SELECT id,use_count FROM master_vehicles WHERE plate_normalized='沪A92137'");
    assert.ok(vehicle && typeof vehicle.id === 'string');
    assert.equal(vehicle?.use_count, 2);
    assert.deepEqual(
      (await db.all('SELECT receipt_id FROM inbound_vehicle_uses WHERE vehicle_id=?', [vehicle.id]))
        .map((row) => row.receipt_id)
        .sort(),
      [first.id, reused.id].sort(),
    );
    assert.equal(
      Number(
        (
          await db.get("SELECT COUNT(*) total FROM operation_log WHERE action='vehicle.auto-create' AND target_id=?", [
            vehicle.id,
          ])
        )?.total,
      ),
      1,
    );
    for (const input of [undefined, '  ']) {
      const blank = await create(input);
      assert.equal(blank.vehicleNo, null);
      const header = await db.get('SELECT vehicle_id,vehicle_no FROM inbound_receipts WHERE id=?', [blank.id]);
      assert.deepEqual([header?.vehicle_id, header?.vehicle_no], [null, null]);
      assert.equal(await db.get('SELECT 1 FROM inbound_vehicle_uses WHERE receipt_id=?', [blank.id]), undefined);
    }
  } finally {
    await context.dispose();
  }
});

test('工作台按类型与单据去重、同车分组，包含入库全部实际状态', async () => {
  const context = await numberingFixture();
  const { db, web } = context;
  try {
    await db.run("UPDATE outbound_orders SET vehicle_no='浙A12345',created_at=UTC_TIMESTAMP(3) WHERE id='DEMO-001'");
    const labels = { pending: '待确认', confirmed: '已入账', reversed: '已撤销', voided: '已作废（未入账）' };
    const expected = new Map();
    for (const [state, label] of Object.entries(labels)) {
      const receipt = (
        await web
          .post('/api/v1/inbound')
          .set('origin', origin)
          .set('idempotency-key', randomUUID())
          .send({ ...newReceipt(), vehicleNo: '浙A12345' })
          .expect(200)
      ).body.data;
      await db.run('UPDATE inbound_receipts SET posting_state=? WHERE id=?', [state, receipt.id]);
      if (state === 'pending') {
        await db.run(
          `INSERT INTO outbound_orders(id,order_no,customer_name,owner_code,owner_name_snapshot,warehouse_code,vehicle_no,created_at)
          SELECT ?,?,customer_name,owner_code,owner_name_snapshot,warehouse_code,vehicle_no,UTC_TIMESTAMP(3)
          FROM outbound_orders WHERE id='DEMO-001'`,
          [receipt.id, 'OUT-SAME-ID'],
        );
      }
      expected.set(`/inbound/${receipt.id}`, label);
    }
    const period = { from: new Date(Date.now() - 60000).toISOString(), to: new Date(Date.now() + 60000).toISOString() };
    const result = await dashboardVehicles(db, period);
    const samePlate = result.items.filter((item) => item.vehicle === '浙A12345');
    assert.equal(samePlate.length, 6);
    assert.ok(samePlate.every((item) => item.count.value === 6));
    assert.equal(result.total.value, new Set(result.items.map((item) => item.href)).size);
    assert.ok(samePlate.some((item) => item.kind === 'outbound' && item.href === '/outbound/DEMO-001'));
    assert.deepEqual(
      new Map(samePlate.filter((item) => item.kind === 'inbound').map((item) => [item.href, item.label])),
      expected,
    );
  } finally {
    await context.dispose();
  }
});

test('030 空迁移可往返，关联或任一车号列非空时在 DDL 前拒绝回退', async () => {
  const { db, dispose } = await fixture('030_inbound_vehicle');
  try {
    await migrateDown(db);
    assert.equal(await db.get("SHOW TABLES LIKE 'inbound_vehicle_uses'"), undefined);
    await migrateUp(db, '030_inbound_vehicle');
    const vehicleId = randomUUID(),
      receiptId = `030-${randomUUID()}`;
    await db.run(
      `INSERT INTO master_vehicles(id,plate_original,plate_normalized,active,source,use_count,created_at,updated_at)
      VALUES(?,?,?,1,'manual',0,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3))`,
      [vehicleId, '沪A49213', '沪A49213'],
    );
    await db.run(
      `INSERT INTO inbound_receipts(id,receipt_no,supplier_code,warehouse_code,created_by,created_at,status,posting_state)
      VALUES(?,?,'DEMO-SUPPLIER','DEMO-WH','owner',UTC_TIMESTAMP(3),'pending','pending')`,
      [receiptId, `RK-${receiptId}`],
    );
    await db.run('INSERT INTO inbound_vehicle_uses(vehicle_id,receipt_id,created_at) VALUES(?,?,UTC_TIMESTAMP(3))', [
      vehicleId,
      receiptId,
    ]);
    await assert.rejects(migrateDown(db), /inbound_vehicle_uses.*含有数据/);
    await db.run('DELETE FROM inbound_vehicle_uses WHERE receipt_id=?', [receiptId]);
    for (const params of [
      [vehicleId, null],
      [null, '沪A49213'],
    ]) {
      await db.run('UPDATE inbound_receipts SET vehicle_id=?,vehicle_no=? WHERE id=?', [...params, receiptId]);
      await assert.rejects(migrateDown(db), /入库车号已有数据/);
      assert.equal(
        (await db.get("SELECT state FROM schema_migrations WHERE id='030_inbound_vehicle'"))?.state,
        'applied',
      );
    }
  } finally {
    await dispose();
  }
});
