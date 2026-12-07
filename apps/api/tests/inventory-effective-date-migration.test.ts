import { test } from 'node:test';
import { rewindP53Migrations } from './p53-fixture.ts';
import assert from 'node:assert/strict';
import { createTestDatabase } from '../../../scripts/mysql/test-database.ts';
import { migrateDown, migrateUp } from '../src/db/migrate.ts';
import { fixture } from './fixture.ts';

const owner = "(SELECT code FROM master_owners WHERE is_default=1)";

async function insertOperation(db: Awaited<ReturnType<typeof fixture>>['db'], id: string, type: string, target: string, at: string) {
  await db.run(
    `INSERT INTO inventory_operations(id,operation_type,target_id,reason,actor,created_at)
    VALUES(?,?,?,'P3-0a 迁移回填夹具','owner',?)`,
    [id, type, target, at],
  );
}

async function insertJournal(
  db: Awaited<ReturnType<typeof fixture>>['db'],
  input: {
    operationId?: string | null;
    orderId?: string | null;
    receiptId?: string | null;
    created: string;
    sourceId?: string | null;
    sourceRowJson?: string | null;
  },
) {
  await db.run(
    `INSERT INTO stock_journal(operation_id,order_id,inbound_receipt_id,warehouse_code,owner_code,product_code,
    packages_delta,tonnes_delta,packages_before,packages_after,tonnes_before,tonnes_after,created_at,
    source_id,source_row_json,source_del_flag)
    VALUES(?,?,?,'DEMO-WH',${owner},'ACR-032',1,'0.3025',
    IF(? IS NULL,NULL,0),IF(? IS NULL,NULL,1),IF(? IS NULL,NULL,'0.0000'),IF(? IS NULL,NULL,'0.3025'),
    ?,?,?,0)`,
    [
      input.operationId ?? null,
      input.orderId ?? null,
      input.receiptId ?? null,
      input.operationId ?? null,
      input.operationId ?? null,
      input.operationId ?? null,
      input.operationId ?? null,
      input.created,
      input.sourceId ?? null,
      input.sourceRowJson ?? null,
    ],
  );
}

async function seedBackfillFixture(db: Awaited<ReturnType<typeof fixture>>['db']) {
  await insertOperation(db, 'p3a-inbound-op', 'inbound.confirm', 'P3A-IN', '2026-12-01 02:00:00.000');
  await db.run(
    `INSERT INTO inbound_receipts(id,receipt_no,owner_code,legacy_supplier_code,warehouse_code,created_by,created_at,
    posting_state,status,confirmation_operation_id,business_date)
    VALUES('P3A-IN','RK-20261130-901','DEMO-SUPPLIER','DEMO-SUPPLIER','DEMO-WH','owner','2026-11-30 02:00:00.000',
    'confirmed','confirmed','p3a-inbound-op','2026-11-30')`,
  );
  await insertJournal(db, { operationId: 'p3a-inbound-op', receiptId: 'P3A-IN', created: '2026-12-01 02:00:00.000' });

  await insertOperation(db, 'p3a-outbound-op', 'outbound.confirm', 'P3A-OUT', '2026-12-01 03:00:00.000');
  await db.run(
    `INSERT INTO outbound_orders(id,order_no,customer_name,customer_code,owner_code,owner_name_snapshot,
    warehouse_code,vehicle_no,status,created_at,business_date,source_del_flag)
    VALUES('P3A-OUT','CK-20261129-901','合成客户 1','DEMO-CUST-1','DEMO-SUPPLIER','合成货主','DEMO-WH','迁移夹具',
    'partially_shipped','2026-11-29 02:00:00.000','2026-11-29',0)`,
  );
  await db.run(
    `INSERT INTO outbound_shipments(id,order_id,seq,vehicle_no,shipped_at,business_date,operator,operation_id)
    VALUES('p3a-shipment','P3A-OUT',1,'迁移夹具','2026-12-01 03:00:00.000','2026-11-29','owner','p3a-outbound-op')`,
  );
  await insertJournal(db, { operationId: 'p3a-outbound-op', orderId: 'P3A-OUT', created: '2026-12-01 03:00:00.000' });

  // 出库确认缺少发货批次时回退出库单业务日期。
  await insertOperation(db, 'p3a-outbound-fallback', 'outbound.confirm', 'P3A-OUT2', '2026-12-02 03:00:00.000');
  await db.run(
    `INSERT INTO outbound_orders(id,order_no,customer_name,customer_code,owner_code,owner_name_snapshot,
    warehouse_code,vehicle_no,status,created_at,business_date,source_del_flag)
    VALUES('P3A-OUT2','CK-20261128-901','合成客户 2','DEMO-CUST-1','DEMO-SUPPLIER','合成货主','DEMO-WH','迁移夹具',
    'confirmed','2026-11-28 02:00:00.000','2026-11-28',0)`,
  );
  await insertJournal(db, {
    operationId: 'p3a-outbound-fallback',
    orderId: 'P3A-OUT2',
    created: '2026-12-02 03:00:00.000',
  });

  await insertOperation(db, 'p3a-reverse-op', 'inbound.reverse', 'P3A-IN', '2026-12-05 10:00:00.000');
  await insertJournal(db, { operationId: 'p3a-reverse-op', receiptId: 'P3A-IN', created: '2026-12-05 10:00:00.000' });
  await insertOperation(db, 'p3a-adjust-op', 'stock.adjust', 'DEMO-WH/ACR-032', '2026-12-06 10:00:00.000');
  await insertJournal(db, { operationId: 'p3a-adjust-op', created: '2026-12-06 10:00:00.000' });
  await insertOperation(db, 'p3a-stocktake-op', 'stocktake.post', 'P3A-TAKE', '2026-12-07 10:00:00.000');
  await insertJournal(db, { operationId: 'p3a-stocktake-op', created: '2026-12-07 10:00:00.000' });
  await insertOperation(db, 'p3a-correct-op', 'stock.correct', 'p3a-correction', '2026-12-08 10:00:00.000');
  await insertJournal(db, { operationId: 'p3a-correct-op', created: '2026-12-08 10:00:00.000' });

  // 入库确认带日期更正链时，回填取最新有效业务日期。
  await insertOperation(db, 'p3a-inbound-corrected', 'inbound.confirm', 'P3A-IN2', '2026-12-01 04:00:00.000');
  await db.run(
    `INSERT INTO inbound_receipts(id,receipt_no,owner_code,legacy_supplier_code,warehouse_code,created_by,created_at,
    posting_state,status,confirmation_operation_id,business_date)
    VALUES('P3A-IN2','RK-20261120-901','DEMO-SUPPLIER','DEMO-SUPPLIER','DEMO-WH','owner','2026-11-20 02:00:00.000',
    'confirmed','confirmed','p3a-inbound-corrected','2026-11-20')`,
  );
  await insertJournal(db, { operationId: 'p3a-inbound-corrected', receiptId: 'P3A-IN2', created: '2026-12-01 04:00:00.000' });
  await db.run(
    `INSERT INTO document_date_corrections(id,document_kind,document_id,previous_correction_id,before_date,after_date,
    reason,actor,operation_id,created_at,revision)
    VALUES('p3a-dc-1','inbound','P3A-IN2',NULL,'2026-11-20','2026-11-21','P3-0a 回填夹具','owner',UUID(),'2026-11-22 00:00:00.000',1)`,
  );
  await db.run(
    `INSERT INTO document_date_corrections(id,document_kind,document_id,previous_correction_id,before_date,after_date,
    reason,actor,operation_id,created_at,revision)
    VALUES('p3a-dc-2','inbound','P3A-IN2','p3a-dc-1','2026-11-21','2026-11-22','P3-0a 回填夹具','owner',UUID(),'2026-11-23 00:00:00.000',2)`,
  );

  // 出库确认存在日期更正时，最新有效业务日期优先于批次日期。
  await insertOperation(db, 'p3a-outbound-corrected', 'outbound.confirm', 'P3A-OUT3', '2026-12-01 05:00:00.000');
  await db.run(
    `INSERT INTO outbound_orders(id,order_no,customer_name,customer_code,owner_code,owner_name_snapshot,
    warehouse_code,vehicle_no,status,created_at,business_date,source_del_flag)
    VALUES('P3A-OUT3','CK-20261120-901','合成客户 3','DEMO-CUST-1','DEMO-SUPPLIER','合成货主','DEMO-WH','迁移夹具',
    'partially_shipped','2026-11-20 02:00:00.000','2026-11-20',0)`,
  );
  await db.run(
    `INSERT INTO outbound_shipments(id,order_id,seq,vehicle_no,shipped_at,business_date,operator,operation_id)
    VALUES('p3a-shipment-2','P3A-OUT3',1,'迁移夹具','2026-11-25 03:00:00.000','2026-11-25','owner','p3a-outbound-corrected')`,
  );
  await insertJournal(db, {
    operationId: 'p3a-outbound-corrected',
    orderId: 'P3A-OUT3',
    created: '2026-12-01 05:00:00.000',
  });
  await db.run(
    `INSERT INTO document_date_corrections(id,document_kind,document_id,previous_correction_id,before_date,after_date,
    reason,actor,operation_id,created_at,revision)
    VALUES('p3a-dc-3','outbound','P3A-OUT3',NULL,'2026-11-20','2026-11-23','P3-0a 回填夹具','owner',UUID(),'2026-11-24 00:00:00.000',1)`,
  );

  // 历史 ERP 流水：优先 source_row_json.create_time（旧系统本地时间）。
  await insertJournal(db, {
    created: '2026-05-07 14:13:37.000',
    sourceId: 'p3a-legacy-json',
    sourceRowJson: JSON.stringify({ create_time: '2026-05-07 22:13:37', change_qty: 1 }),
  });
  // 历史流水缺 create_time：回退 created_at 上海日（UTC 20:00 = 上海次日）。
  await insertJournal(db, {
    created: '2026-06-30 20:00:00.000',
    sourceId: 'p3a-legacy-no-time',
    sourceRowJson: '{}',
  });
  // 无来源、无操作的本地流水：同样按 created_at 上海日并标记。
  await insertJournal(db, { created: '2026-07-15 01:00:00.000' });
}

test('039 空库 up/down/再迁移，effective_date 非空且建归属日索引', async () => {
  const { db, dispose } = await createTestDatabase('038_custom_field_index');
  try {
    assert.equal(await db.get("SHOW COLUMNS FROM stock_journal LIKE 'effective_date'"), undefined);
    await migrateUp(db);
    const date = await db.get("SHOW COLUMNS FROM stock_journal LIKE 'effective_date'");
    const source = await db.get("SHOW COLUMNS FROM stock_journal LIKE 'effective_date_source'");
    assert.equal(date?.Null, 'NO');
    assert.equal(source?.Null, 'NO');
    assert.equal(source?.Default, null, '推算来源必须由写入方显式提供');
    const index = await db.all("SHOW INDEX FROM stock_journal WHERE Key_name='journal_effective_cell'");
    assert.deepEqual(
      index.map((row) => row.Column_name),
      ['effective_date', 'warehouse_code', 'owner_code', 'product_code'],
    );

    // 047（桶层盘点）与 046（桶更正证据）为最新迁移：先回退空表 047/046，再回退 045/044（桶层/行身份）、043（作业清单）、
    // 042（单据行批次/计量）、041（基础多用户）、
    // 040（会计期间）、039（归属日派生列）验证列可删除。
    await rewindP53Migrations(db);

    await migrateDown(db); // 054 P5-2 月单/趟级更正链（空表）
    await migrateDown(db); // 053 P5-1 趟次/计划变更（空证据，结构回退）
    await migrateDown(db); // 052 P5-0 发货行四态/盘盈货主（空证据，结构回退）
    await migrateDown(db); // 051 删除 stock 兼容视图（结构回退，保留物理表）
    await migrateDown(db); // 050 聚合表改名（结构回退，保留库存）
    await migrateDown(db); // 049 P3-0e（空表）
    await migrateDown(db); // 048 导入任务（空表）
    await migrateDown(db); // 047 桶层盘点
    await migrateDown(db); // 046 桶更正证据表
    await migrateDown(db); // 045 桶层/切换运行
    await migrateDown(db); // 044 行身份/桶基础表
    await migrateDown(db); // 043 作业清单
    await migrateDown(db); // 042 单据行批次/等级/计量模式/件重
    await migrateDown(db); // 041
    await migrateDown(db);
    await migrateDown(db);
    assert.equal(await db.get("SHOW COLUMNS FROM stock_journal LIKE 'effective_date'"), undefined);
    assert.equal(await db.get("SHOW COLUMNS FROM stock_journal LIKE 'effective_date_source'"), undefined);
    assert.equal(await db.get("SHOW INDEX FROM stock_journal WHERE Key_name='journal_effective_cell'"), undefined);

    await migrateUp(db);
    assert.equal((await db.get("SHOW COLUMNS FROM stock_journal LIKE 'effective_date'"))?.Null, 'NO');
    console.log('P3A_MIGRATION empty=up/down/up columns=2 index=journal_effective_cell');
  } finally {
    await dispose();
  }
});

test('039 回填确认/撤销/调整/盘点/更正与历史回退，库存与流水金额不变', async () => {
  const f = await fixture('038_custom_field_index');
  try {
    await seedBackfillFixture(f.db);
    const stockColumns =
      'warehouse_code,owner_code,product_code,packages,weight_tonnes,source_id,source_del_flag,source_row_json';
    const beforeStock = await f.db.all(
      `SELECT ${stockColumns} FROM stock ORDER BY warehouse_code,owner_code,product_code`,
    );
    const beforeTotals = await f.db.get(
      'SELECT COUNT(*) AS rows_,SUM(packages_delta) AS packages,SUM(tonnes_delta) AS tonnes FROM stock_journal',
    );
    const beforeDeltas = await f.db.all(
      'SELECT operation_id,created_at,packages_delta,tonnes_delta,packages_before,packages_after FROM stock_journal ORDER BY id',
    );

    await migrateUp(f.db);

    const rows = await f.db.all(
      `SELECT j.operation_id,j.effective_date,j.effective_date_source
      FROM stock_journal j ORDER BY j.id`,
    );
    const effective = rows.map((row) => [row.operation_id, row.effective_date, row.effective_date_source]);
    assert.deepEqual(effective, [
      ['p3a-inbound-op', '2026-11-30', 'business_date'],
      ['p3a-outbound-op', '2026-11-29', 'business_date'],
      ['p3a-outbound-fallback', '2026-11-28', 'business_date'],
      ['p3a-reverse-op', '2026-12-05', 'operation'],
      ['p3a-adjust-op', '2026-12-06', 'operation'],
      ['p3a-stocktake-op', '2026-12-07', 'operation'],
      ['p3a-correct-op', '2026-12-08', 'operation'],
      ['p3a-inbound-corrected', '2026-11-22', 'business_date'],
      ['p3a-outbound-corrected', '2026-11-23', 'business_date'],
      [null, '2026-05-07', 'created_at'],
      [null, '2026-07-01', 'created_at'],
      [null, '2026-07-15', 'created_at'],
    ]);

    const afterStock = await f.db.all(
      `SELECT ${stockColumns} FROM stock_aggregate ORDER BY warehouse_code,owner_code,product_code`,
    );
    const afterTotals = await f.db.get(
      'SELECT COUNT(*) AS rows_,SUM(packages_delta) AS packages,SUM(tonnes_delta) AS tonnes FROM stock_journal',
    );
    const afterDeltas = await f.db.all(
      'SELECT operation_id,created_at,packages_delta,tonnes_delta,packages_before,packages_after FROM stock_journal ORDER BY id',
    );
    assert.deepEqual(afterStock, beforeStock);
    assert.deepEqual(afterTotals, beforeTotals);
    assert.deepEqual(afterDeltas, beforeDeltas);

    await assert.rejects(
      f.db.run(
        `INSERT INTO stock_journal(warehouse_code,owner_code,product_code,packages_delta,tonnes_delta,created_at)
        VALUES('DEMO-WH',${owner},'ACR-032',1,'0.3025',UTC_TIMESTAMP(3))`,
      ),
      /effective_date/,
    );

    const columns = await f.db.all("SHOW COLUMNS FROM stock_journal WHERE Field='effective_date'");
    assert.equal(columns[0]?.Null, 'NO');
    // 派生列允许回退：先回退 047（桶层盘点，空表）、046（桶更正证据，空表）、045/044、043（作业清单，空表）、042（单据行批次/计量）、041（基础多用户）与
    // 040（会计期间，空表），down 再删除两列，再 up 按同一口径回填，数量与单据事实不变。
    await rewindP53Migrations(f.db);

    await migrateDown(f.db); // 054 P5-2 月单/趟级更正链（空表）
    await migrateDown(f.db); // 053 P5-1 趟次/计划变更（空证据，结构回退）
    await migrateDown(f.db); // 052 P5-0 发货行四态/盘盈货主（空证据，结构回退）
    await migrateDown(f.db); // 051 删除 stock 兼容视图（结构回退，保留物理表）
    await migrateDown(f.db); // 050 聚合表改名（结构回退，保留库存）
    await migrateDown(f.db); // 049 P3-0e（空表）
    await migrateDown(f.db); // 048 导入任务（空表）
    await migrateDown(f.db); // 047 桶层盘点
    await migrateDown(f.db); // 046 桶更正证据表
    await migrateDown(f.db); // 045 桶层/切换运行
    await migrateDown(f.db); // 044 行身份/桶基础表
    await migrateDown(f.db); // 043 作业清单
    await migrateDown(f.db); // 042 单据行批次/等级/计量模式/件重
    await migrateDown(f.db); // 041
    await migrateDown(f.db);
    await migrateDown(f.db);
    assert.equal(await f.db.get("SHOW COLUMNS FROM stock_journal LIKE 'effective_date'"), undefined);
    await migrateUp(f.db);
    const replayed = await f.db.all('SELECT operation_id,effective_date,effective_date_source FROM stock_journal ORDER BY id');
    assert.deepEqual(
      replayed.map((row) => [row.operation_id, row.effective_date, row.effective_date_source]),
      effective,
    );
    const finalStock = await f.db.all(
      `SELECT ${stockColumns} FROM stock_aggregate ORDER BY warehouse_code,owner_code,product_code`,
    );
    const finalTotals = await f.db.get(
      'SELECT COUNT(*) AS rows_,SUM(packages_delta) AS packages,SUM(tonnes_delta) AS tonnes FROM stock_journal',
    );
    assert.deepEqual(finalStock, beforeStock);
    assert.deepEqual(finalTotals, beforeTotals);
    console.log(
      'P3A_MIGRATION backfill=12 rows inbound=2026-11-30 outbound=2026-11-29 fallback=2026-11-28 reverse/adjust/stocktake/correct=operation correction_chain=latest legacy=created_at down/up_replay=identical stock_unchanged=true',
    );
  } finally {
    await f.dispose();
  }
});
