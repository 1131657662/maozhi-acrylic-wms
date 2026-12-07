import { test } from 'node:test';
import { rewindP53Migrations } from './p53-fixture.ts';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { fixture, actor } from './fixture.ts';
import { createOutboundPlan } from '../src/features/outbound/plans.ts';
import { getOrder } from '../src/features/outbound/repository.ts';
import { confirmOutbound } from '../src/features/outbound/confirm.ts';
import { tripList } from '../src/features/trips/read.ts';
import { changeOutboundPlan } from '../src/features/outbound/plan-changes.ts';
import { endPendingLine } from '../src/features/outbound/line-closures.ts';
import { listPendingItems } from '../src/features/outbound/pending-items.ts';
import { migrateDown, migrateUp } from '../src/db/migrate.ts';
import type { Database } from '../src/db/mysql.ts';

async function plan(db: Database) {
  return createOutboundPlan(
    db,
    {
      customerCode: 'DEMO-CUST-1',
      ownerCode: 'DEMO-SUPPLIER',
      warehouseCode: 'DEMO-WH',
      vehicleNo: 'P51-M',
      lines: [{ productCode: 'ACR-032', plannedPackages: 10, plannedWeightGrams: 3000000 }],
    },
    randomUUID(),
    actor,
  );
}

async function confirm(db: Database, orderId: string) {
  const before = await getOrder(db, orderId);
  return confirmOutbound(db, {
    planId: orderId,
    expected: before,
    lines: [{ lineId: before.lines[0]!.id, actualPackages: 1, actualWeightGrams: 300000 }],
    key: randomUUID(),
    actor,
  });
}

const versions = (order: { revision: number; digest: string }) => ({
  revision: order.revision,
  digest: order.digest,
});

test('P5-1 053 up：七表/关联列存在，历史发货回填唯一趟次，单活动趟唯一键生效，旧库 fail closed', async () => {
  const c = await fixture('052_p50_ledger_disposition');
  try {
    const order = await plan(c.db);
    await confirm(c.db, order.id);
    await assert.rejects(tripList(c.db, order.id), (error: { code?: string }) => error.code === 'SCHEMA_NOT_MIGRATED');
    const current = await getOrder(c.db, order.id);
    await assert.rejects(
      changeOutboundPlan(
        c.db,
        order.id,
        {
          ...versions(current),
          reason: '旧库变更',
          changes: [
            { kind: 'increase_line', lineId: current.lines[0]!.id, plannedPackages: 11, plannedWeightGrams: 3300000 },
          ],
        },
        randomUUID(),
        actor,
      ),
      (error: { code?: string }) => error.code === 'SCHEMA_NOT_MIGRATED',
    );
    await assert.rejects(
      endPendingLine(
        c.db,
        order.id,
        current.lines[0]!.id,
        { ...versions(current), reason: '旧库结束' },
        randomUUID(),
        actor,
      ),
      (error: { code?: string }) => error.code === 'SCHEMA_NOT_MIGRATED',
    );
    await assert.rejects(
      listPendingItems(c.db, order.id, randomUUID()),
      (error: { code?: string }) => error.code === 'SCHEMA_NOT_MIGRATED',
    );
    await migrateUp(c.db);
    const trip = await c.db.get('SELECT id,order_id,trip_no,status,vehicle_no FROM outbound_trips WHERE order_id=?', [
      order.id,
    ]);
    assert.equal(Number(trip?.trip_no), 1);
    assert.equal(trip?.status, 'confirmed');
    const shipment = await c.db.get('SELECT trip_id FROM outbound_shipments WHERE order_id=?', [order.id]);
    assert.equal(shipment?.trip_id, trip?.id);
    for (const table of [
      'outbound_trips',
      'outbound_trip_lines',
      'outbound_pending_items',
      'outbound_plan_changes',
      'outbound_plan_change_lines',
      'outbound_line_closures',
      'outbound_trip_vehicle_changes',
    ])
      assert.ok(await c.db.get(`SHOW TABLES LIKE '${table}'`), table);
    assert.ok(await c.db.get("SHOW COLUMNS FROM outbound_shipments LIKE 'trip_id'"));
    assert.ok(await c.db.get("SHOW COLUMNS FROM outbound_work_sessions LIKE 'trip_id'"));
    assert.ok(await c.db.get("SHOW COLUMNS FROM scan_facts LIKE 'trip_id'"));
    assert.ok(await c.db.get("SHOW COLUMNS FROM outbound_lines LIKE 'origin'"));
    const id = randomUUID();
    await c.db.run(
      `INSERT INTO outbound_trips(id,order_id,trip_no,status,vehicle_no,opened_by,opened_at)
       VALUES(?,?,2,'loading','P51-M','owner',UTC_TIMESTAMP(3))`,
      [id, order.id],
    );
    await assert.rejects(
      c.db.run(
        `INSERT INTO outbound_trips(id,order_id,trip_no,status,vehicle_no,opened_by,opened_at)
         VALUES(?,?,3,'weight_pending','P51-M','owner',UTC_TIMESTAMP(3))`,
        [randomUUID(), order.id],
      ),
      /ER_DUP_ENTRY|Duplicate entry/,
    );
    console.log('P51_053_UP tables=7 backfill=1 active_unique=ok old_db=SCHEMA_NOT_MIGRATED');
  } finally {
    await c.dispose();
  }
});

test('P5-1 053 down：仅有已确认趟次可回退并再 up；开放趟次/计划变更拒绝回退', async () => {
  const c = await fixture('052_p50_ledger_disposition');
  try {
    const order = await plan(c.db);
    await confirm(c.db, order.id);
    await migrateUp(c.db);
    await rewindP53Migrations(c.db);

    await migrateDown(c.db); // 054 P5-2 月单/趟级更正链（空表）
    await migrateDown(c.db); // 053 P5-1
    assert.equal(await c.db.get("SHOW COLUMNS FROM outbound_shipments LIKE 'trip_id'"), undefined);
    assert.equal(await c.db.get("SHOW TABLES LIKE 'outbound_trips'"), undefined);
    await migrateUp(c.db);
    assert.ok(await c.db.get("SHOW TABLES LIKE 'outbound_trips'"));
    console.log('P51_053_DOWN columns=restored tables=restored up_again=ok');
  } finally {
    await c.dispose();
  }

  const open = await fixture();
  try {
    const order = await plan(open.db);
    await open.db.run(
      `INSERT INTO outbound_trips(id,order_id,trip_no,status,vehicle_no,opened_by,opened_at)
       VALUES(?,?,1,'loading','P51-M','owner',UTC_TIMESTAMP(3))`,
      [randomUUID(), order.id],
    );
    await rewindP53Migrations(open.db);

    await migrateDown(open.db); // 054 P5-2 月单/趟级更正链（空表）
    await assert.rejects(migrateDown(open.db), /未确认\/已取消的趟次/);
  } finally {
    await open.dispose();
  }

  const change = await fixture();
  try {
    const order = await plan(change.db);
    await change.db.run(
      `INSERT INTO outbound_plan_changes(id,order_id,change_no,reason,base_revision,actor,created_at)
       VALUES(?,?,1,'测试变更',0,'owner',UTC_TIMESTAMP(3))`,
      [randomUUID(), order.id],
    );
    await rewindP53Migrations(change.db);

    await migrateDown(change.db); // 054 P5-2 月单/趟级更正链（空表）
    await assert.rejects(migrateDown(change.db), /outbound_plan_changes/);
  } finally {
    await change.dispose();
  }
});
