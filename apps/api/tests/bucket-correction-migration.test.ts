import { test } from 'node:test';
import { rewindP53Migrations } from './p53-fixture.ts';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createTestDatabase } from '../../../scripts/mysql/test-database.ts';
import { migrateDown, migrateUp } from '../src/db/migrate.ts';
import { seedDemo } from '../src/db/seed-test.ts';

import { stockReadTable } from '../src/db/schema-support.ts';

type Db = Awaited<ReturnType<typeof createTestDatabase>>['db'];

async function fingerprint(db: Db) {
  const table = await stockReadTable(db);
  return db.get(`SELECT
    (SELECT COUNT(*) FROM ${table}) AS stockRows,
    (SELECT COALESCE(SUM(packages),0) FROM ${table}) AS packages,
    (SELECT COALESCE(SUM(weight_tonnes),0) FROM ${table}) AS tonnes,
    (SELECT COUNT(*) FROM stock_journal) AS journalRows,
    (SELECT COALESCE(SUM(packages_delta),0) FROM stock_journal) AS journalPackages,
    (SELECT COALESCE(SUM(tonnes_delta),0) FROM stock_journal) AS journalTonnes`);
}

async function showCreate(db: Db, table: string): Promise<string> {
  const row = await db.get(`SHOW CREATE TABLE \`${table}\``);
  return String(row?.['Create Table']).replace(/ AUTO_INCREMENT=\d+/g, '');
}

async function identity(db: Db) {
  const product = (await db.get("SELECT id,owner_code FROM master_products WHERE code='ACR-032'"))!;
  return { productId: String(product.id), owner: String(product.owner_code) };
}

async function operation(db: Db, type: string, target: string) {
  const id = randomUUID();
  await db.run(
    `INSERT INTO inventory_operations(id,operation_type,target_id,reason,actor,created_at)
    VALUES(?,?,?,?, 'owner',UTC_TIMESTAMP(3))`,
    [id, type, target, '046 迁移测试'],
  );
  return id;
}

async function shipment(db: Db, orderId: string, seq: number, opId: string) {
  const id = randomUUID();
  if (await db.get("SHOW COLUMNS FROM outbound_shipments LIKE 'trip_id'")) {
    const tripId = randomUUID();
    await db.run(
      `INSERT INTO outbound_trips(id,order_id,trip_no,status,vehicle_no,business_date,opened_by,opened_at,
        closed_by,closed_at) VALUES(?,?,?,'confirmed','测试车辆',CURDATE(),'owner',UTC_TIMESTAMP(3),
        'owner',UTC_TIMESTAMP(3))`,
      [tripId, orderId, seq],
    );
    await db.run(
      `INSERT INTO outbound_shipments(id,order_id,trip_id,seq,vehicle_no,shipped_at,business_date,operator,operation_id)
      VALUES(?,?,?,?,'测试车辆',UTC_TIMESTAMP(3),CURDATE(),'owner',?)`,
      [id, orderId, tripId, seq, opId],
    );
  } else
    await db.run(
      `INSERT INTO outbound_shipments(id,order_id,seq,vehicle_no,shipped_at,business_date,operator,operation_id)
      VALUES(?,?,?,'测试车辆',UTC_TIMESTAMP(3),CURDATE(),'owner',?)`,
      [id, orderId, seq, opId],
    );
  return id;
}

async function shipmentLine(db: Db, shipmentId: string, lineId: string, packages = 2, grams = 600000) {
  await db.run(
    `INSERT INTO outbound_shipment_lines(shipment_id,order_line_id,packages,weight_grams) VALUES(?,?,?,?)`,
    [shipmentId, lineId, packages, grams],
  );
  const row = await db.get(
    'SELECT id FROM outbound_shipment_lines WHERE shipment_id=? AND order_line_id=?',
    [shipmentId, lineId],
  );
  return String(row?.id);
}

test('P3-3b2a 046 up/down/再 up：桶更正证据表、约束负例与 down 数据守卫', async () => {
  const c = await createTestDatabase('045_bucket_switch');
  try {
    await seedDemo(c.db, 'test-only-password');
    const { productId, owner } = await identity(c.db);
    const before = await fingerprint(c.db);

    await migrateUp(c.db);
    assert.equal(
      (await c.db.get("SELECT state FROM schema_migrations WHERE id='046_bucket_correction'"))?.state,
      'applied',
    );
    // 结构：完整桶键 + 件数前后值 + 生成列；父表复合唯一键存在。
    assert.deepEqual(
      (
        await c.db.all(
          `SELECT column_name AS name FROM information_schema.columns
          WHERE table_schema=DATABASE() AND table_name='document_correction_bucket_lines' ORDER BY ordinal_position`,
        )
      ).map((row) => row.name),
      [
        'correction_id',
        'outbound_line_id',
        'shipment_line_id',
        'owner_code',
        'product_id',
        'batch_id',
        'grade',
        'batch_key',
        'grade_key',
        'piece_weight_grams',
        'pieces_before',
        'pieces_after',
        'pieces_delta',
      ],
    );
    assert.ok(
      await c.db.get("SHOW INDEX FROM outbound_shipment_lines WHERE Key_name='shipment_line_identity'"),
      '046 必须补 (id,order_line_id) 复合唯一键作为发货行 FK 父索引',
    );
    const fks = (
      await c.db.all(
        `SELECT constraint_name AS name FROM information_schema.table_constraints
        WHERE table_schema=DATABASE() AND table_name='document_correction_bucket_lines' AND constraint_type='FOREIGN KEY'
        ORDER BY constraint_name`,
      )
    ).map((row) => row.name);
    assert.deepEqual(fks, [
      'correction_bucket_batch_product_fk',
      'correction_bucket_correction_fk',
      'correction_bucket_line_fk',
      'correction_bucket_product_owner_fk',
      'correction_bucket_shipment_fk',
    ]);

    // 准备合法证据：更正单 + 发货明细 + 桶键。
    const correctionId = randomUUID();
    const correctionOp = await operation(c.db, 'stock.correct', correctionId);
    await c.db.run(
      `INSERT INTO document_corrections(id,number,outbound_order_id,revision,reason,actor,created_at,operation_id)
      VALUES(?,?,'DEMO-001',1,'046 迁移测试','owner',UTC_TIMESTAMP(3),?)`,
      [correctionId, `CZ-046-${correctionId.slice(0, 8)}`, correctionOp],
    );
    const confirm1 = await operation(c.db, 'outbound.confirm', 'DEMO-001');
    const confirm2 = await operation(c.db, 'outbound.confirm', 'DEMO-002');
    const ship1 = await shipment(c.db, 'DEMO-001', 1, confirm1);
    const ship2 = await shipment(c.db, 'DEMO-002', 1, confirm2);
    const line1 = await shipmentLine(c.db, ship1, 'DEMO-001-L1');
    const line2 = await shipmentLine(c.db, ship2, 'DEMO-002-L1');
    const insert = `INSERT INTO document_correction_bucket_lines
      (correction_id,outbound_line_id,shipment_line_id,owner_code,product_id,batch_id,grade,
       piece_weight_grams,pieces_before,pieces_after,pieces_delta) VALUES(?,?,?,?,?,?,?,?,?,?,?)`;
    const base = [correctionId, 'DEMO-001-L1', line1, owner, productId];
    await c.db.run(insert, [...base, null, null, 305000, 3, 2, -1]);
    // 有批号的桶键允许带等级（等级依附批次）。
    const batchId = randomUUID();
    await c.db.run(
      `INSERT INTO product_batches(id,owner_code,product_id,batch_no,created_at,updated_at)
      VALUES(?,?,?,'B-046-1',UTC_TIMESTAMP(3),UTC_TIMESTAMP(3))`,
      [batchId, owner, productId],
    );
    await c.db.run(insert, [...base, batchId, 'A', 300000, 1, 0, -1]);
    assert.equal(
      Number(
        (await c.db.get('SELECT COUNT(*) AS n FROM document_correction_bucket_lines'))?.n,
      ),
      2,
    );

    // 负例：主键重复、前后差、100g 精度、等级依附批次、等级空串。
    await assert.rejects(c.db.run(insert, [...base, null, null, 305000, 3, 2, -1]), /Duplicate entry/i);
    await assert.rejects(c.db.run(insert, [...base, null, null, 305000, 3, 2, -2]), /check constraint/i);
    await assert.rejects(c.db.run(insert, [...base, null, null, 305550, 3, 2, -1]), /check constraint/i);
    await assert.rejects(c.db.run(insert, [...base, null, 'A', 306000, 1, 0, -1]), /check constraint/i);
    await assert.rejects(c.db.run(insert, [...base, batchId, '', 306000, 1, 0, -1]), /check constraint/i);
    await assert.rejects(c.db.run(insert, [...base, null, null, 306000, 1, 1, 0]), /check constraint/i);
    // 负例：批次不属于该商品。
    const otherProduct = randomUUID();
    await c.db.run(
      `INSERT INTO master_products(code,id,owner_code,name,active,created_at,updated_at,source_kind,source_del_flag,inventory_eligible)
      VALUES('ACR-046-OTHER',?,?,'046 其他商品',1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3),'erp-product',0,1)`,
      [otherProduct, owner],
    );
    const otherBatch = randomUUID();
    await c.db.run(
      `INSERT INTO product_batches(id,owner_code,product_id,batch_no,created_at,updated_at)
      VALUES(?,?,?,'B-046-OTHER',UTC_TIMESTAMP(3),UTC_TIMESTAMP(3))`,
      [otherBatch, owner, otherProduct],
    );
    await assert.rejects(c.db.run(insert, [...base, otherBatch, 'A', 307000, 1, 0, -1]), /foreign key constraint/i);
    // 负例：发货明细不属于该订单行（复合外键）。
    await assert.rejects(
      c.db.run(insert, [correctionId, 'DEMO-001-L1', line2, owner, productId, null, null, 308000, 1, 0, -1]),
      /foreign key constraint/i,
    );

    // down 守卫：先回退空的 047（桶层盘点），再有更正证据时拒绝 046；
    // 删除证据后 046 down/再 up 结构一致，库存/流水指纹不变。
    const structure = await showCreate(c.db, 'document_correction_bucket_lines');
    await rewindP53Migrations(c.db);

    await migrateDown(c.db); // 054 P5-2 月单/趟级更正链（空表）
    await migrateDown(c.db); // 053 P5-1 趟次/计划变更（空证据，结构回退）
    await migrateDown(c.db); // 052 P5-0 发货行四态/盘盈货主（空证据，结构回退）
    await migrateDown(c.db); // 051 删除 stock 兼容视图（结构回退，保留物理表）
    await migrateDown(c.db); // 050 聚合表改名（结构回退，保留库存）
    await migrateDown(c.db); // 049 P3-0e（空表）
    await migrateDown(c.db); // 048 导入任务（空表）
    await migrateDown(c.db); // 047 桶层盘点（空表）
    await assert.rejects(migrateDown(c.db), /document_correction_bucket_lines 含有数据/);
    await c.db.run('DELETE FROM document_correction_bucket_lines');
    await migrateDown(c.db);
    assert.equal(await c.db.get("SHOW TABLES LIKE 'document_correction_bucket_lines'"), undefined);
    assert.equal(
      await c.db.get("SHOW INDEX FROM outbound_shipment_lines WHERE Key_name='shipment_line_identity'"),
      undefined,
    );
    await migrateUp(c.db);
    assert.equal(await showCreate(c.db, 'document_correction_bucket_lines'), structure);
    assert.deepEqual(await fingerprint(c.db), before, '046 up/down 不得改变库存/流水');
    console.log('P3_3B2A_046 up=table+parentUq down=guard+drop replay=pass fingerprint=unchanged');
  } finally {
    await c.dispose();
  }
});
