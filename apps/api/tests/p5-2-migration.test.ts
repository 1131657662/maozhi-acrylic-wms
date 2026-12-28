import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { fixture } from './fixture.ts';
import { loginWeb } from './account-fixture.ts';
import { migrateDown, migrateUp } from '../src/db/migrate.ts';
import { p52Ready } from '../src/db/schema-support.ts';
import type { Database } from '../src/db/mysql.ts';

const origin = 'http://127.0.0.1:5173';

async function statementTables(db: Database) {
  const tables = await db.all(
    `SELECT TABLE_NAME AS name FROM information_schema.TABLES
     WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME IN
     ('monthly_statement_documents','monthly_statements','monthly_statement_lines',
      'monthly_statement_changes','outbound_trip_date_corrections')`,
  );
  return tables.map((row) => String(row.name)).sort();
}

async function insertTrip(db: Database): Promise<string> {
  const id = randomUUID();
  await db.run(
    `INSERT INTO outbound_trips(id,order_id,trip_no,status,vehicle_no,business_date,opened_by,opened_at,closed_by,closed_at)
     VALUES(?,'DEMO-001',1,'confirmed','054-T','2026-11-01','owner',UTC_TIMESTAMP(3),'owner',UTC_TIMESTAMP(3))`,
    [id],
  );
  return id;
}

async function insertDocument(db: Database, period = '2026-11', seq = 1): Promise<string> {
  const id = randomUUID();
  await db.run(
    `INSERT INTO monthly_statement_documents(id,statement_no,period,owner_seq,owner_code,created_at,created_by)
     VALUES(?,?,?,?,'DEMO-SUPPLIER',UTC_TIMESTAMP(3),'owner')`,
    [id, `DZ${period.replace('-', '')}-${String(seq).padStart(3, '0')}`, period, seq],
  );
  return id;
}

async function insertStatement(db: Database, documentId: string): Promise<string> {
  const id = randomUUID();
  await db.run(
    `INSERT INTO monthly_statements(
      id,document_id,version,status,owner_name_snapshot,generated_at,generated_by,generated_by_name)
     VALUES(?,?,1,'original','合成货主',UTC_TIMESTAMP(3),'owner','owner')`,
    [id, documentId],
  );
  return id;
}

test('P5-2 054 up：旧库月单接口 409 且既有出库不 500；五表/索引/触发器完整，约束与 down 守卫生效', async () => {
  const c = await fixture('053_p51_trips_plan_changes');
  const web = await loginWeb(c.app, 'owner', 'test-only-password');
  try {
    assert.equal(await p52Ready(c.db), false);
    const blocked = await web.get('/api/v1/statements').expect(409);
    assert.equal(blocked.body.code, 'SCHEMA_NOT_MIGRATED');
    const generateBlocked = await web
      .post('/api/v1/statements/generate')
      .set('Origin', origin)
      .set('Idempotency-Key', randomUUID())
      .send({ period: '2026-11', ownerCode: 'DEMO-SUPPLIER', mode: 'original' })
      .expect(409);
    assert.equal(generateBlocked.body.code, 'SCHEMA_NOT_MIGRATED');
    await web.get('/api/v1/outbound').expect(200);

    await migrateUp(c.db);
    assert.equal(await p52Ready(c.db), true);
    assert.deepEqual(await statementTables(c.db), [
      'monthly_statement_changes',
      'monthly_statement_documents',
      'monthly_statement_lines',
      'monthly_statements',
      'outbound_trip_date_corrections',
    ]);
    const list = await web.get('/api/v1/statements').expect(200);
    assert.equal(list.body.data.total, 0);

    const indexes = await c.db.all(
      `SELECT DISTINCT INDEX_NAME AS name FROM information_schema.STATISTICS
       WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME IN
       ('monthly_statement_documents','monthly_statements','monthly_statement_lines',
        'monthly_statement_changes','outbound_trip_date_corrections')`,
    );
    const indexNames = indexes.map((row) => String(row.name));
    for (const expected of [
      'p52_doc_no',
      'p52_doc_seq',
      'p52_doc_owner_period',
      'p52_statement_version',
      'p52_line_no',
      'p52_change_no',
      'p52_trip_correction_seq',
    ])
      assert.ok(indexNames.includes(expected), expected);
    const triggers = (await c.db.all('SHOW TRIGGERS')).map((row) => String(row.Trigger));
    for (const expected of [
      'p52_doc_no_update',
      'p52_doc_no_delete',
      'p52_statement_no_update',
      'p52_statement_no_delete',
      'p52_line_no_update',
      'p52_line_no_delete',
      'p52_change_no_update',
      'p52_change_no_delete',
      'p52_trip_correction_no_update',
      'p52_trip_correction_no_delete',
    ])
      assert.ok(triggers.includes(expected), expected);

    // 约束正反例：非法月份、重复单号/货主期间、原版跳号、更正版缺原因/被取代版本、行方向/数量符号、差额类型。
    await assert.rejects(insertDocument(c.db, '2026-13'), /p52_doc_period_chk|Check constraint/);
    const documentId = await insertDocument(c.db);
    await assert.rejects(insertDocument(c.db), /ER_DUP_ENTRY|Duplicate entry/);
    await assert.rejects(
      c.db.run(
        `INSERT INTO monthly_statements(
          id,document_id,version,status,owner_name_snapshot,generated_at,generated_by,generated_by_name)
         VALUES(?,?,2,'original','合成货主',UTC_TIMESTAMP(3),'owner','owner')`,
        [randomUUID(), documentId],
      ),
      /p52_statement_original_chk|Check constraint/,
    );
    await assert.rejects(
      c.db.run(
        `INSERT INTO monthly_statements(
          id,document_id,version,status,supersedes_statement_id,supersedes_version,owner_name_snapshot,
          generated_at,generated_by,generated_by_name)
         VALUES(?,?,2,'correction',NULL,1,'合成货主',UTC_TIMESTAMP(3),'owner','owner')`,
        [randomUUID(), documentId],
      ),
      /p52_statement_correction_chk|Check constraint/,
    );
    const statementId = await insertStatement(c.db, documentId);
    await c.db.run(
      `INSERT INTO monthly_statement_lines(
        id,statement_id,line_no,direction,line_kind,source_kind,source_id,source_no,document_no,
        business_date,warehouse_code,warehouse_name,product_code,product_name,packages,weight_tonnes)
       VALUES(?,?,1,'outbound','fact','outbound_trip',?,?,?,'2026-11-01','W','仓','P','商品',10,'3.0000')`,
      [randomUUID(), statementId, randomUUID(), 'DEMO-OUT', 'DEMO-OUT'],
    );
    await c.db.run(
      `INSERT INTO monthly_statement_lines(
        id,statement_id,line_no,direction,line_kind,source_kind,source_id,source_no,document_no,
        business_date,warehouse_code,warehouse_name,product_code,product_name,packages,weight_tonnes,reason)
       VALUES(?,?,2,'outbound','correction','outbound_correction',?,?,?, '2026-11-02','W','仓','P','商品',-1,'-0.3000','数量更正')`,
      [randomUUID(), statementId, randomUUID(), 'CZ-1', 'DEMO-OUT'],
    );
    await assert.rejects(
      c.db.run(
        `INSERT INTO monthly_statement_lines(
          id,statement_id,line_no,direction,line_kind,source_kind,source_id,source_no,document_no,
          business_date,warehouse_code,warehouse_name,product_code,product_name,packages,weight_tonnes)
         VALUES(?,?,3,'sideways','fact','outbound_trip',?,?,?,'2026-11-01','W','仓','P','商品',1,'0.3000')`,
        [randomUUID(), statementId, randomUUID(), 'X', 'X'],
      ),
      /p52_line_direction_chk|Check constraint/,
    );
    await assert.rejects(
      c.db.run(
        `INSERT INTO monthly_statement_lines(
          id,statement_id,line_no,direction,line_kind,source_kind,source_id,source_no,document_no,
          business_date,warehouse_code,warehouse_name,product_code,product_name,packages,weight_tonnes)
         VALUES(?,?,3,'outbound','fact','outbound_trip',?,?,?,'2026-11-01','W','仓','P','商品',-1,'-0.3000')`,
        [randomUUID(), statementId, randomUUID(), 'X', 'X'],
      ),
      /p52_line_qty_chk|Check constraint/,
    );
    await assert.rejects(
      c.db.run(
        `INSERT INTO monthly_statement_lines(
          id,statement_id,line_no,direction,line_kind,source_kind,source_id,source_no,document_no,
          business_date,warehouse_code,warehouse_name,product_code,product_name,packages,weight_tonnes)
         VALUES(?,?,3,'outbound','correction','outbound_correction',?,?,?,'2026-11-01','W','仓','P','商品',0,'0.0000')`,
        [randomUUID(), statementId, randomUUID(), 'X', 'X'],
      ),
      /p52_line_qty_chk|Check constraint/,
    );
    await c.db.run(
      `INSERT INTO monthly_statement_changes(
        id,statement_id,change_no,change_kind,direction,source_kind,source_id,source_no,document_no,
        business_date,packages_before,tonnes_before,packages_after,tonnes_after,packages_delta,tonnes_delta,reason)
       VALUES(?,?,1,'changed','outbound','outbound_trip',?,?,?,'2026-11-01',10,'3.0000',9,'2.7000',-1,'-0.3000','数量更正')`,
      [randomUUID(), statementId, randomUUID(), 'DEMO-OUT', 'DEMO-OUT'],
    );
    await assert.rejects(
      c.db.run(
        `INSERT INTO monthly_statement_changes(
          id,statement_id,change_no,change_kind,direction,source_kind,source_id,source_no,document_no,
          business_date,reason)
         VALUES(?,?,2,'sideways','outbound','outbound_trip',?,?,?,'2026-11-01','原因')`,
        [randomUUID(), statementId, randomUUID(), 'X', 'X'],
      ),
      /p52_change_kind_chk|Check constraint/,
    );

    // 趟级更正链：唯一序号、原因长度、外键；触发器禁止改写/删除历史证据。
    const tripId = await insertTrip(c.db);
    await c.db.run(
      `INSERT INTO outbound_trip_date_corrections(id,trip_id,order_id,seq,before_date,after_date,reason,actor,created_at)
       VALUES(?,?,'DEMO-001',1,'2026-11-01','2026-12-01','业务日期更正','owner',UTC_TIMESTAMP(3))`,
      [randomUUID(), tripId],
    );
    await assert.rejects(
      c.db.run(
        `INSERT INTO outbound_trip_date_corrections(id,trip_id,order_id,seq,before_date,after_date,reason,actor,created_at)
         VALUES(?,?,'DEMO-001',1,'2026-11-01','2026-12-02','业务日期更正','owner',UTC_TIMESTAMP(3))`,
        [randomUUID(), tripId],
      ),
      /ER_DUP_ENTRY|Duplicate entry/,
    );
    await assert.rejects(
      c.db.run(
        `INSERT INTO outbound_trip_date_corrections(id,trip_id,order_id,seq,before_date,after_date,reason,actor,created_at)
         VALUES(?,?,'DEMO-001',2,'2026-11-01','2026-12-02','x','owner',UTC_TIMESTAMP(3))`,
        [randomUUID(), tripId],
      ),
      /p52_trip_correction_reason_chk|Check constraint/,
    );
    await assert.rejects(
      c.db.run(
        `INSERT INTO outbound_trip_date_corrections(id,trip_id,order_id,seq,before_date,after_date,reason,actor,created_at)
         VALUES(?,?,'DEMO-001',2,'2026-11-01','2026-12-02','业务日期更正','owner',UTC_TIMESTAMP(3))`,
        [randomUUID(), randomUUID()],
      ),
      /ER_NO_REFERENCED_ROW|foreign key/i,
    );
    await assert.rejects(
      c.db.run('UPDATE monthly_statement_lines SET packages=packages+1 WHERE statement_id=?', [statementId]),
      /immutable/i,
    );
    await assert.rejects(
      c.db.run('DELETE FROM monthly_statements WHERE id=?', [statementId]),
      /immutable/i,
    );
    await assert.rejects(
      c.db.run("UPDATE outbound_trip_date_corrections SET after_date='2026-12-03' WHERE trip_id=?", [tripId]),
      /immutable/i,
    );
  await migrateDown(c.db); // 068 R1-F07 更正行非零约束放宽（空/无零差额行，结构回退）
  await migrateDown(c.db); // 067 R1-F05 结束行修订（空/仅原始快照且无 0/0 结束量，结构回退）
  await migrateDown(c.db); // 066 R1-F01 盘点快照货主（无新冻结 owner 证据，结构回退）
  await migrateDown(c.db); // 065 出库计划行仅指定等级（无仅等级行，恢复 042 约束）
  await migrateDown(c.db); // 064 计费（空表、空柜型，结构回退）
  await migrateDown(c.db); // 063 B9 print (empty)
  await migrateDown(c.db); // 062 P24 目录（空结构回退）
  await migrateDown(c.db); // 061 P21 出库趟次柜号（空证据，结构回退）
  await migrateDown(c.db); // 060 P19 通用显示方案（空表、无重量来源）
  await migrateDown(c.db); // 059 P12-1 小程序绑定（空表）
  await migrateDown(c.db); // 058 P11 业务字典/导入扩展（空字典）
  await migrateDown(c.db); // 057 P6-2 异常包规格快照（只删列）
    await migrateDown(c.db); // 056 P5-3 目录 owner 化（测试库无货主目录/商品映射）
    await migrateDown(c.db); // 055 P5-3 货主作业设置（空表、无绑定）
    await assert.rejects(migrateDown(c.db), /monthly_statement_documents/);
    console.log('P52_054_UP tables=5 indexes=7 triggers=10 constraints=ok old_db=SCHEMA_NOT_MIGRATED down_guard=ok');
  } finally {
    await c.dispose();
  }
});

test('P5-2 054 down：空表可回退并再 up，回退只影响 054', async () => {
  const c = await fixture('053_p51_trips_plan_changes');
  try {
    await migrateUp(c.db);
    await migrateDown(c.db); // 068 R1-F07 更正行非零约束放宽（空/无零差额行，结构回退）
    await migrateDown(c.db); // 067 R1-F05 结束行修订（空/仅原始快照且无 0/0 结束量，结构回退）
    await migrateDown(c.db); // 066 R1-F01 盘点快照货主（无新冻结 owner 证据，结构回退）
    await migrateDown(c.db); // 065 出库计划行仅指定等级（无仅等级行，恢复 042 约束）
    await migrateDown(c.db); // 064 计费（空表、空柜型，结构回退）
    await migrateDown(c.db); // 063 B9 print (empty)
    await migrateDown(c.db); // 062 P24 目录（空结构回退）
    await migrateDown(c.db); // 061 P21 出库趟次柜号（空证据，结构回退）
    await migrateDown(c.db); // 060 P19 通用显示方案（空表、无重量来源）
    await migrateDown(c.db); // 059
    await migrateDown(c.db); // 058
    await migrateDown(c.db); // 057
    await migrateDown(c.db); // 056
    await migrateDown(c.db); // 055
    await migrateDown(c.db); // 054
    assert.deepEqual(await statementTables(c.db), []);
    assert.equal(await p52Ready(c.db), false);
    assert.ok(await c.db.get("SELECT id FROM schema_migrations WHERE id='053_p51_trips_plan_changes'"));
    await migrateUp(c.db);
    assert.deepEqual(await statementTables(c.db), [
      'monthly_statement_changes',
      'monthly_statement_documents',
      'monthly_statement_lines',
      'monthly_statements',
      'outbound_trip_date_corrections',
    ]);
    assert.ok(await c.db.get("SELECT id FROM schema_migrations WHERE id='054_p52_owner_statements'"));
    console.log('P52_054_DOWN empty=ok tables_restored=5 up_again=ok preceding_chain=kept');
  } finally {
    await c.dispose();
  }
});
