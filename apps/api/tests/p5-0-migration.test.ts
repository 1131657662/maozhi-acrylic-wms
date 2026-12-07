import { test } from 'node:test';
import { rewindP53Migrations } from './p53-fixture.ts';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { fixture, actor } from './fixture.ts';
import { createOutboundPlan } from '../src/features/outbound/plans.ts';
import { getOrder } from '../src/features/outbound/repository.ts';
import { confirmOutbound } from '../src/features/outbound/confirm.ts';
import { migrateUp, migrateDown } from '../src/db/migrate.ts';
import type { Database } from '../src/db/mysql.ts';

async function plan(db: Database, lines = 1) {
  return createOutboundPlan(
    db,
    {
      customerCode: 'DEMO-CUST-1',
      ownerCode: 'DEMO-SUPPLIER',
      warehouseCode: 'DEMO-WH',
      vehicleNo: 'P50M',
      lines: Array.from({ length: lines }, () => ({
        productCode: 'ACR-032',
        plannedPackages: 10,
        plannedWeightGrams: 3000000,
      })),
    },
    randomUUID(),
    actor,
  );
}
async function confirm(db: Database, id: string, lines: unknown[]) {
  const before = await getOrder(db, id);
  return confirmOutbound(db, { planId: id, expected: before, lines: lines as never, key: randomUUID(), actor });
}
async function columns(db: Database, table: string) {
  return (
    await db.all(
      `SELECT COLUMN_NAME AS name FROM information_schema.COLUMNS
       WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=? ORDER BY ORDINAL_POSITION`,
      [table],
    )
  ).map((row) => String(row.name));
}
async function fingerprint(db: Database) {
  return {
    stock: await db.get(
      'SELECT COUNT(*) AS rows_,COALESCE(SUM(packages),0) AS packages,COALESCE(SUM(weight_tonnes),0) AS tonnes FROM stock_aggregate',
    ),
    journal: await db.get('SELECT COUNT(*) AS rows_ FROM stock_journal'),
    shipments: await db.get('SELECT COUNT(*) AS rows_ FROM outbound_shipment_lines'),
  };
}
async function countTake(db: Database) {
  const id = randomUUID();
  await db.run(
    `INSERT INTO stocktakes(id,number,warehouse_code,scope_kind,status,snapshot_at,journal_watermark,snapshot_hash,
      line_count,created_by,mode) VALUES(?,?,'DEMO-WH','warehouse','counting',UTC_TIMESTAMP(3),0,'',0,'owner','open')`,
    [id, `PD-${id.slice(0, 13)}`],
  );
  return id;
}
async function insertDiscovery(db: Database, takeId: string) {
  const id = randomUUID();
  await db.run(
    `INSERT INTO stocktake_discovery_lines
      (id,stocktake_id,warehouse_code,product_code,packages,weight_grams,reason,actor,created_at,updated_at)
      VALUES(?,?,'DEMO-WH','ACR-032',1,200000,'合成盘盈','owner',UTC_TIMESTAMP(3),UTC_TIMESTAMP(3))`,
    [id, takeId],
  );
  return id;
}

test('P5-0 052 up：历史发货行=shipped、盘盈回填商品货主、触发器不可改 owner、库存指纹不变', async () => {
  const c = await fixture('051_stock_view_drop');
  try {
    const order = await plan(c.db);
    await confirm(c.db, order.id, [
      { lineId: order.lines[0]!.id, actualPackages: 1, actualWeightGrams: 200000 },
    ]);
    const take = await countTake(c.db);
    const discovery = await insertDiscovery(c.db, take);
    const before = await fingerprint(c.db);

    await migrateUp(c.db);

    assert.equal(
      (await c.db.get("SELECT state FROM schema_migrations WHERE id='052_p50_ledger_disposition'"))?.state,
      'applied',
    );
    const shipmentCols = await columns(c.db, 'outbound_shipment_lines');
    assert.ok(shipmentCols.includes('line_disposition'));
    assert.ok(shipmentCols.includes('not_shipped_reason'));
    const shipment = await c.db.get(
      `SELECT id,line_disposition,not_shipped_reason FROM outbound_shipment_lines
       WHERE order_line_id=? ORDER BY id DESC LIMIT 1`,
      [order.lines[0]!.id],
    );
    assert.equal(shipment?.line_disposition, 'shipped');
    assert.equal(shipment?.not_shipped_reason, null);
    // R3：052 三条 CHECK 的正反向长期回归（不是临时用例）。
    await assert.rejects(
      c.db.run("UPDATE outbound_shipment_lines SET line_disposition='not_shipped',packages=1 WHERE id=?", [
        String(shipment!.id),
      ]),
      /shipment_line_not_shipped_chk/,
    );
    await assert.rejects(
      c.db.run("UPDATE outbound_shipment_lines SET line_disposition='shipped',not_shipped_reason='不应有' WHERE id=?", [
        String(shipment!.id),
      ]),
      /shipment_line_not_shipped_reason_chk/,
    );
    await c.db.run(
      `UPDATE outbound_shipment_lines
       SET line_disposition='not_shipped',packages=0,weight_grams=0,not_shipped_reason='本趟未装'
       WHERE id=?`,
      [String(shipment!.id)],
    );
    const checked = await c.db.get(
      'SELECT line_disposition,packages,weight_grams,not_shipped_reason FROM outbound_shipment_lines WHERE id=?',
      [String(shipment!.id)],
    );
    assert.deepEqual(
      {
        lineDisposition: checked?.line_disposition,
        packages: Number(checked?.packages),
        weightGrams: Number(checked?.weight_grams),
        reason: checked?.not_shipped_reason,
      },
      { lineDisposition: 'not_shipped', packages: 0, weightGrams: 0, reason: '本趟未装' },
    );

    const discoveryRow = await c.db.get('SELECT owner_code FROM stocktake_discovery_lines WHERE id=?', [discovery]);
    assert.equal(discoveryRow?.owner_code, 'DEMO-SUPPLIER');
    assert.deepEqual(await fingerprint(c.db), before);
    assert.equal((await c.db.all("SHOW TRIGGERS LIKE 'stocktake_discovery_lines'")).length, 3);
    await assert.rejects(
      c.db.run('UPDATE stocktake_discovery_lines SET owner_code=?,version=version+1 WHERE id=?', [
        'OTHER',
        discovery,
      ]),
      /immutable/,
    );
    await rewindP53Migrations(c.db);

    await migrateDown(c.db); // 054 P5-2 月单/趟级更正链（空表）
    await migrateDown(c.db); // 053 P5-1 趟次（本用例只有已确认趟次，允许结构回退）
    await assert.rejects(migrateDown(c.db), /拒绝回退 052/);
    console.log(
      'P50_052_UP shipment=shipped discovery_owner=DEMO-SUPPLIER triggers=3 check_positive/negative=pass fingerprint=unchanged down=guarded',
    );
  } finally {
    await c.dispose();
  }
});

test('P5-0 052 down：无未装/盘盈证据可回退并再 up', async () => {
  const c = await fixture('051_stock_view_drop');
  try {
    const order = await plan(c.db);
    await confirm(c.db, order.id, [
      { lineId: order.lines[0]!.id, actualPackages: 1, actualWeightGrams: 200000 },
    ]);
    await migrateUp(c.db);
    assert.ok((await columns(c.db, 'outbound_shipment_lines')).includes('line_disposition'));

    await rewindP53Migrations(c.db);


    await migrateDown(c.db); // 054 P5-2 月单/趟级更正链（空表）
    await migrateDown(c.db); // 053 P5-1 趟次/计划变更（本用例只有已确认趟次，允许结构回退）
    assert.equal(
      await c.db.get("SELECT id FROM schema_migrations WHERE id='053_p51_trips_plan_changes'"),
      undefined,
    );
    await migrateDown(c.db); // 052 P5-0 发货行四态/盘盈货主
    assert.equal(
      await c.db.get("SELECT id FROM schema_migrations WHERE id='052_p50_ledger_disposition'"),
      undefined,
    );
    const columnNames = await columns(c.db, 'outbound_shipment_lines');
    assert.equal(columnNames.includes('line_disposition'), false);
    assert.equal(columnNames.includes('not_shipped_reason'), false);
    assert.equal((await columns(c.db, 'stocktake_discovery_lines')).includes('owner_code'), false);
    assert.equal(Number((await c.db.get('SELECT COUNT(*) AS n FROM outbound_shipment_lines'))?.n), 1);
    assert.equal((await c.db.all("SHOW TRIGGERS LIKE 'stocktake_discovery_lines'")).length, 3);

    await migrateUp(c.db);
    assert.ok((await columns(c.db, 'outbound_shipment_lines')).includes('line_disposition'));
    console.log('P50_052_DOWN columns=restored rows_kept=true trigger=restored up_again=applied');
  } finally {
    await c.dispose();
  }
});

test('P5-0 052 down：存在本趟未装证据拒绝回退', async () => {
  const c = await fixture('051_stock_view_drop');
  try {
    const order = await plan(c.db, 2);
    await migrateUp(c.db);
    await confirm(c.db, order.id, [
      { lineId: order.lines[0]!.id, lineDisposition: 'shipped', actualPackages: 1, actualWeightGrams: 200000 },
      {
        lineId: order.lines[1]!.id,
        lineDisposition: 'not_shipped',
        actualPackages: null,
        actualWeightGrams: null,
      },
    ]);
    // 053 的趟次行是 P5-1 证据；本用例只验证 052 的 not_shipped 守卫，先清掉 053 证据再回退。
    await c.db.run('DELETE FROM outbound_trip_lines');
    await rewindP53Migrations(c.db);

    await migrateDown(c.db); // 054 P5-2 月单/趟级更正链（空表）
    await migrateDown(c.db); // 053 P5-1 趟次/计划变更（已确认趟次，允许结构回退）
    await assert.rejects(migrateDown(c.db), /本趟未装/);
    assert.equal(
      (await c.db.get("SELECT state FROM schema_migrations WHERE id='052_p50_ledger_disposition'"))?.state,
      'applied',
    );
    assert.ok((await columns(c.db, 'outbound_shipment_lines')).includes('line_disposition'));
    console.log('P50_052_DOWN_GUARD not_shipped=blocked migration=applied');
  } finally {
    await c.dispose();
  }
});
