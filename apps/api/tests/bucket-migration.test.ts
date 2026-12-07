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

async function productIdentity(db: Db) {
  const row = (await db.get("SELECT id,owner_code FROM master_products WHERE code='ACR-032'"))!;
  return { id: String(row.id), owner: String(row.owner_code) };
}

test('P3-3b1 044/045 up/down/再 up：行身份回填、桶层结构、库层约束与 down 守卫', async () => {
  const c = await createTestDatabase('043_outbound_work_list');
  try {
    await seedDemo(c.db, 'test-only-password');
    const { id: productId, owner } = await productIdentity(c.db);
    await c.db.run(
      `INSERT INTO stock_journal(warehouse_code,owner_code,product_code,packages_delta,tonnes_delta,created_at,
        effective_date,effective_date_source)
      VALUES('DEMO-WH',?,'ACR-032',1,'0.1000',UTC_TIMESTAMP(3),CURDATE(),'operation')`,
      [owner],
    );
    const before = await fingerprint(c.db);

    await migrateUp(c.db);
    const applied = await c.db.all(
      "SELECT id,state FROM schema_migrations WHERE id IN ('044_bucket_base','045_bucket_switch') ORDER BY id",
    );
    assert.deepEqual(
      applied.map((row) => [row.id, row.state]),
      [
        ['044_bucket_base', 'applied'],
        ['045_bucket_switch', 'applied'],
      ],
    );

    // 044：行身份回填 = 单头货主 + product_code 唯一映射；历史聚合流水仍是 aggregate。
    assert.deepEqual(await c.db.get("SELECT owner_code,product_id FROM outbound_lines WHERE id='DEMO-001-L1'"), {
      owner_code: owner,
      product_id: productId,
    });
    const identity = await c.db.get(`SELECT
      (SELECT COUNT(*) FROM inbound_lines WHERE owner_code IS NULL OR product_id IS NULL) AS inboundBad,
      (SELECT COUNT(*) FROM outbound_lines WHERE owner_code IS NULL OR product_id IS NULL) AS outboundBad`);
    assert.deepEqual(
      Object.fromEntries(Object.entries(identity ?? {}).map(([key, value]) => [key, Number(value)])),
      { inboundBad: 0, outboundBad: 0 },
    );
    assert.deepEqual(
      await c.db.get(
        "SELECT inventory_layer,product_id,batch_id,grade,pieces_delta FROM stock_journal WHERE inventory_layer='aggregate'",
      ),
      {
        inventory_layer: 'aggregate',
        product_id: null,
        batch_id: null,
        grade: null,
        pieces_delta: null,
      },
    );
    const lineColumns = await c.db.all(
      `SELECT table_name AS name,column_name AS col FROM information_schema.columns
      WHERE table_schema=DATABASE() AND table_name IN ('inbound_lines','outbound_lines')
        AND column_name IN ('owner_code','product_id') ORDER BY table_name,column_name`,
    );
    assert.deepEqual(lineColumns.map((row) => [row.name, row.col]), [
      ['inbound_lines', 'owner_code'],
      ['inbound_lines', 'product_id'],
      ['outbound_lines', 'owner_code'],
      ['outbound_lines', 'product_id'],
    ]);
    const bucketColumns = (
      await c.db.all(
        `SELECT column_name AS name FROM information_schema.columns
        WHERE table_schema=DATABASE() AND table_name='stock_buckets' ORDER BY ordinal_position`,
      )
    ).map((row) => row.name);
    assert.deepEqual(bucketColumns, [
      'warehouse_code',
      'owner_code',
      'product_id',
      'batch_id',
      'grade',
      'batch_key',
      'grade_key',
      'piece_weight_grams',
      'pieces',
      'is_shadow',
      'switch_run_id',
      'last_location_code',
      'last_stack_code',
      'last_inbound_at',
      'created_at',
      'updated_at',
      'rough_area',
      'packaging_trait',
      'rough_location_updated_at',
    ]);
    const indexes = (
      await c.db.all(
        `SELECT DISTINCT index_name AS name FROM information_schema.statistics
        WHERE table_schema=DATABASE() AND table_name='stock_journal'
          AND index_name IN ('journal_product_owner','journal_batch_product','journal_balance_layer',
            'journal_bucket_key','journal_effective_layer') ORDER BY index_name`,
      )
    ).map((row) => row.name);
    assert.deepEqual(indexes, [
      'journal_balance_layer',
      'journal_batch_product',
      'journal_bucket_key',
      'journal_effective_layer',
      'journal_product_owner',
    ]);
    const journalFks = (
      await c.db.all(
        `SELECT constraint_name AS name FROM information_schema.table_constraints
        WHERE table_schema=DATABASE() AND table_name='stock_journal' AND constraint_type='FOREIGN KEY'
          AND constraint_name IN ('journal_product_owner_fk','journal_batch_product_fk') ORDER BY name`,
      )
    ).map((row) => row.name);
    assert.deepEqual(journalFks, ['journal_batch_product_fk', 'journal_product_owner_fk']);
    assert.ok(await c.db.get("SHOW TABLES LIKE 'stock_bucket_switch_runs'"));
    assert.deepEqual(await fingerprint(c.db), before, '044/045 不得改变库存/流水');

    // 045 操作类型扩展：stock.bucket_switch 可写，未知类型仍被 CHECK 拒绝。
    const switchOperation = randomUUID();
    const adjustOperation = randomUUID();
    await c.db.run(
      `INSERT INTO inventory_operations(id,operation_type,target_id,reason,actor,created_at)
      VALUES(?,'stock.bucket_switch','switch-1','切换验收','owner',UTC_TIMESTAMP(3)),
        (?,'stock.adjust','adjust-1','流水验收','owner',UTC_TIMESTAMP(3))`,
      [switchOperation, adjustOperation],
    );
    await assert.rejects(
      c.db.run(
        `INSERT INTO inventory_operations(id,operation_type,target_id,reason,actor,created_at)
        VALUES(?,'stock.bogus','x','非法类型','owner',UTC_TIMESTAMP(3))`,
        [randomUUID()],
      ),
      /check constraint/i,
    );

    // 桶键约束：NULL 批次/等级唯一、影子/实桶共存、等级依附批次、100g 精度、批次归属。
    const now = 'UTC_TIMESTAMP(3)';
    await c.db.run(
      `INSERT INTO stock_buckets(warehouse_code,owner_code,product_id,piece_weight_grams,pieces,created_at,updated_at)
      VALUES('DEMO-WH',?,?,305500,2,${now},${now})`,
      [owner, productId],
    );
    await assert.rejects(
      c.db.run(
        `INSERT INTO stock_buckets(warehouse_code,owner_code,product_id,piece_weight_grams,pieces,created_at,updated_at)
        VALUES('DEMO-WH',?,?,305500,1,${now},${now})`,
        [owner, productId],
      ),
      /Duplicate entry/i,
    );
    const runId = randomUUID();
    await c.db.run(
      `INSERT INTO stock_bucket_switch_runs
        (id,warehouse_code,owner_code,product_id,expected_packages,expected_tonnes,journal_watermark,status,created_by,created_at)
      VALUES(?,'DEMO-WH',?,?,0,'0.0000',0,'shadow','owner',${now})`,
      [runId, owner, productId],
    );
    await c.db.run(
      `INSERT INTO stock_buckets(warehouse_code,owner_code,product_id,piece_weight_grams,pieces,is_shadow,switch_run_id,created_at,updated_at)
      VALUES('DEMO-WH',?,?,305500,0,1,?,${now},${now})`,
      [owner, productId, runId],
    );
    await assert.rejects(
      c.db.run('UPDATE stock_buckets SET switch_run_id=? WHERE is_shadow=0 AND piece_weight_grams=305500', [runId]),
      /check constraint/i,
    );
    await assert.rejects(
      c.db.run(
        `INSERT INTO stock_buckets(warehouse_code,owner_code,product_id,piece_weight_grams,pieces,is_shadow,created_at,updated_at)
        VALUES('DEMO-WH',?,?,306000,0,1,${now},${now})`,
        [owner, productId],
      ),
      /check constraint/i,
    );
    await assert.rejects(
      c.db.run(
        `INSERT INTO stock_buckets(warehouse_code,owner_code,product_id,grade,piece_weight_grams,pieces,created_at,updated_at)
        VALUES('DEMO-WH',?,?,'优等品',307000,1,${now},${now})`,
        [owner, productId],
      ),
      /check constraint/i,
    );
    await assert.rejects(
      c.db.run(
        `INSERT INTO stock_buckets(warehouse_code,owner_code,product_id,piece_weight_grams,pieces,created_at,updated_at)
        VALUES('DEMO-WH',?,?,305551,1,${now},${now})`,
        [owner, productId],
      ),
      /check constraint/i,
    );
    const batchId = randomUUID();
    await c.db.run(
      `INSERT INTO product_batches(id,owner_code,product_id,batch_no,created_at,updated_at)
      VALUES(?,?,?,'B-045-1',${now},${now})`,
      [batchId, owner, productId],
    );
    await assert.rejects(
      c.db.run(
        `INSERT INTO stock_buckets(warehouse_code,owner_code,product_id,batch_id,grade,piece_weight_grams,pieces,created_at,updated_at)
        VALUES('DEMO-WH',?,?,?,'',308000,1,${now},${now})`,
        [owner, productId, batchId],
      ),
      /check constraint/i,
    );
    await c.db.run(
      `INSERT INTO master_products(code,name,active,created_at,updated_at,owner_code)
      VALUES('B-045','其他商品',1,${now},${now},?)`,
      [owner],
    );
    const otherProduct = (await c.db.get("SELECT id FROM master_products WHERE code='B-045'"))!;
    const otherBatch = randomUUID();
    await c.db.run(
      `INSERT INTO product_batches(id,owner_code,product_id,batch_no,created_at,updated_at)
      VALUES(?,?,?,'B-045-2',${now},${now})`,
      [otherBatch, owner, String(otherProduct.id)],
    );
    await assert.rejects(
      c.db.run(
        `INSERT INTO stock_buckets(warehouse_code,owner_code,product_id,batch_id,piece_weight_grams,pieces,created_at,updated_at)
        VALUES('DEMO-WH',?,?,?,309000,1,${now},${now})`,
        [owner, productId, otherBatch],
      ),
      /foreign key/i,
    );

    // 045 流水层约束：桶行必须带完整桶键且聚合 delta=0；聚合行不得带桶键。
    const journalInsert = `INSERT INTO stock_journal
      (warehouse_code,owner_code,product_code,product_id,batch_id,grade,inventory_layer,pieces_delta,piece_weight_grams,
       pieces_before,pieces_after,packages_delta,tonnes_delta,created_at,effective_date,effective_date_source,
       operation_id,packages_before,packages_after,tonnes_before,tonnes_after)`;
    await c.db.run(
      `${journalInsert}
      VALUES('DEMO-WH',?,'ACR-032',?,NULL,NULL,'bucket',2,305500,0,2,0,0,${now},CURDATE(),'operation',?,0,0,0,0)`,
      [owner, productId, adjustOperation],
    );
    assert.ok(await c.db.get("SELECT id FROM stock_journal WHERE inventory_layer='bucket' LIMIT 1"));
    await assert.rejects(
      c.db.run(
        `${journalInsert}
        VALUES('DEMO-WH',?,'ACR-032',?,NULL,NULL,'bucket',2,305500,0,2,1,0,${now},CURDATE(),'operation',?,0,0,0,0)`,
        [owner, productId, adjustOperation],
      ),
      /check constraint/i,
    );
    await assert.rejects(
      c.db.run(
        `${journalInsert}
        VALUES('DEMO-WH',?,'ACR-032',NULL,NULL,NULL,'bucket',2,305500,0,2,0,0,${now},CURDATE(),'operation',?,0,0,0,0)`,
        [owner, adjustOperation],
      ),
      /check constraint/i,
    );
    await assert.rejects(
      c.db.run(
        `${journalInsert}
        VALUES('DEMO-WH',?,'ACR-032',?,NULL,NULL,'bucket',2,305500,0,3,0,0,${now},CURDATE(),'operation',?,0,0,0,0)`,
        [owner, productId, adjustOperation],
      ),
      /check constraint/i,
    );
    await assert.rejects(
      c.db.run(
        `${journalInsert}
        VALUES('DEMO-WH',?,'ACR-032',?,NULL,NULL,'aggregate',NULL,NULL,NULL,NULL,1,'0.1000',${now},CURDATE(),'operation',NULL,NULL,NULL,NULL,NULL)`,
        [owner, productId],
      ),
      /check constraint/i,
    );

    // down 守卫：桶流水 → 切换操作 → 切换运行 → 桶数据，逐层拒绝；清理后才允许回退。
    const journalStructure = await showCreate(c.db, 'stock_journal');
    const bucketStructure = await showCreate(c.db, 'stock_buckets');
    // 047（桶层盘点）/046（桶更正证据）在 045 之上且当前为空表，可先安全回退；否则守卫断言会先落到 046。
    await rewindP53Migrations(c.db);

    await migrateDown(c.db); // 054 P5-2 月单/趟级更正链（空表）
    await migrateDown(c.db); // 053 P5-1 趟次/计划变更（空证据，结构回退）
    await migrateDown(c.db); // 052 P5-0 发货行四态/盘盈货主（空证据，结构回退）
    await migrateDown(c.db); // 051 删除 stock 兼容视图（结构回退，保留物理表）
    await migrateDown(c.db); // 050 聚合表改名（结构回退，保留库存）
    await migrateDown(c.db); // 049 P3-0e（空表）
    await migrateDown(c.db); // 048 导入任务（空表）
    await migrateDown(c.db); // 047
    await migrateDown(c.db); // 046
    assert.equal(await c.db.get("SHOW TABLES LIKE 'document_correction_bucket_lines'"), undefined);
    assert.equal(
      await c.db.get("SHOW INDEX FROM outbound_shipment_lines WHERE Key_name='shipment_line_identity'"),
      undefined,
    );
    await assert.rejects(migrateDown(c.db), /桶层库存流水/);
    await c.db.run("DELETE FROM stock_journal WHERE inventory_layer='bucket'");
    await assert.rejects(migrateDown(c.db), /桶切换操作/);
    await c.db.run("DELETE FROM inventory_operations WHERE operation_type='stock.bucket_switch'");
    await assert.rejects(migrateDown(c.db), /桶切换运行/);
    await c.db.run('DELETE FROM stock_buckets WHERE is_shadow=1');
    await c.db.run('DELETE FROM stock_bucket_switch_runs');
    await assert.rejects(migrateDown(c.db), /件重桶数据/);
    await c.db.run('DELETE FROM stock_buckets');
    await migrateDown(c.db); // 045
    await migrateDown(c.db); // 044
    assert.equal(await c.db.get("SHOW TABLES LIKE 'stock_buckets'"), undefined);
    assert.equal(await c.db.get("SHOW COLUMNS FROM stock_journal LIKE 'inventory_layer'"), undefined);
    assert.equal(await c.db.get("SHOW COLUMNS FROM inbound_lines LIKE 'owner_code'"), undefined);
    assert.equal(await c.db.get("SHOW COLUMNS FROM outbound_lines LIKE 'product_id'"), undefined);
    assert.deepEqual(await fingerprint(c.db), before, 'down 不得丢失库存/流水');
    assert.equal(Number((await c.db.get('SELECT COUNT(*) AS n FROM stock_journal'))?.n), 1);

    // down→up 重放：结构一致、历史聚合流水重新标记 aggregate、无桶/切换行。
    await migrateUp(c.db);
    assert.equal(await showCreate(c.db, 'stock_journal'), journalStructure);
    assert.equal(await showCreate(c.db, 'stock_buckets'), bucketStructure);
    assert.equal(Number((await c.db.get('SELECT COUNT(*) AS n FROM stock_buckets'))?.n), 0);
    assert.equal(Number((await c.db.get('SELECT COUNT(*) AS n FROM stock_bucket_switch_runs'))?.n), 0);
    assert.equal(
      Number((await c.db.get("SELECT COUNT(*) AS n FROM stock_journal WHERE inventory_layer<>'aggregate'"))?.n),
      0,
    );
    assert.deepEqual(await fingerprint(c.db), before);
    console.log('P3_3B1_MIGRATION up=044+045 down=guard4/4 replay=pass fingerprint=unchanged');
  } finally {
    await c.dispose();
  }
});

test('044 preflight 六类异常先于 DDL 拒绝，失败零结构', async () => {
  const c = await createTestDatabase('043_outbound_work_list');
  try {
    await seedDemo(c.db, 'test-only-password');
    const { id: productId, owner } = await productIdentity(c.db);
    await c.db.run(
      `INSERT INTO inbound_receipts(id,receipt_no,owner_code,warehouse_code,created_by,created_at,status,posting_state)
      VALUES('GUARD-IN','RK-GUARD-IN',?,'DEMO-WH','owner',UTC_TIMESTAMP(3),'pending','pending')`,
      [owner],
    );
    const expectReject = async (pattern: RegExp) => {
      await assert.rejects(migrateUp(c.db), pattern);
      assert.equal(await c.db.get("SHOW COLUMNS FROM inbound_lines LIKE 'owner_code'"), undefined);
      assert.equal(await c.db.get("SHOW COLUMNS FROM outbound_lines LIKE 'product_id'"), undefined);
      assert.equal(await c.db.get("SHOW TABLES LIKE 'stock_buckets'"), undefined);
      assert.equal(await c.db.get("SELECT id FROM schema_migrations WHERE id='044_bucket_base'"), undefined);
    };
    // 1) 非历史行商品无法解析
    await c.db.run(
      `INSERT INTO inbound_lines(id,receipt_id,product_code,packages,weight_tonnes)
      VALUES('GUARD-L1','GUARD-IN','MISSING-1',1,'0.1000')`,
    );
    await expectReject(/product_unresolved=1/);
    await c.db.run("DELETE FROM inbound_lines WHERE id='GUARD-L1'");
    // 2) 历史软删来源快照 + 批次 + 商品无法解析（F1）
    const batchId = randomUUID();
    await c.db.run(
      `INSERT INTO product_batches(id,owner_code,product_id,batch_no,created_at,updated_at)
      VALUES(?,?,?,'B-GUARD',UTC_TIMESTAMP(3),UTC_TIMESTAMP(3))`,
      [batchId, owner, productId],
    );
    await c.db.run(
      `INSERT INTO inbound_lines(id,receipt_id,product_code,batch_id,packages,weight_tonnes,source_id,source_del_flag)
      VALUES('GUARD-L2','GUARD-IN','MISSING-2',?,1,'0.1000','legacy-guard-2',1)`,
      [batchId],
    );
    await expectReject(/batch_unresolved=1/);
    await c.db.run("DELETE FROM inbound_lines WHERE id='GUARD-L2'");
    // 3) 行商品货主 ≠ 单头货主
    await c.db.run(
      `INSERT INTO master_owners(code,name,active,created_at,updated_at,source_del_flag,is_default)
      VALUES('S0002','第二货主',1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3),0,0)`,
    );
    await c.db.run(
      `INSERT INTO master_products(code,name,active,created_at,updated_at,owner_code)
      VALUES('OTHER-P','其他商品',1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3),'S0002')`,
    );
    await c.db.run(
      `INSERT INTO inbound_lines(id,receipt_id,product_code,packages,weight_tonnes)
      VALUES('GUARD-L3','GUARD-IN','OTHER-P',1,'0.1000')`,
    );
    await expectReject(/product_owner_mismatch=1/);
    await c.db.run("DELETE FROM inbound_lines WHERE id='GUARD-L3'");
    // 4) 批次商品 ≠ 行商品 / 批次货主 ≠ 单头货主
    const otherProduct = (await c.db.get("SELECT id FROM master_products WHERE code='OTHER-P'"))!;
    const otherBatch = randomUUID();
    await c.db.run(
      `INSERT INTO product_batches(id,owner_code,product_id,batch_no,created_at,updated_at)
      VALUES(?,'S0002',?,'B-GUARD-2',UTC_TIMESTAMP(3),UTC_TIMESTAMP(3))`,
      [otherBatch, String(otherProduct.id)],
    );
    await c.db.run(
      `INSERT INTO inbound_lines(id,receipt_id,product_code,batch_id,packages,weight_tonnes)
      VALUES('GUARD-L4','GUARD-IN','ACR-032',?,1,'0.1000')`,
      [otherBatch],
    );
    await expectReject(/batch_product_mismatch=1.*batch_owner_mismatch=1/);
    await c.db.run("DELETE FROM inbound_lines WHERE id='GUARD-L4'");
    // 5) 非历史孤儿单头
    await c.db.run(
      `INSERT INTO inbound_lines(id,receipt_id,product_code,packages,weight_tonnes)
      VALUES('GUARD-L5','NO-SUCH-DOC','ACR-032',1,'0.1000')`,
    );
    await expectReject(/line_doc_orphan=1/);
    await c.db.run("DELETE FROM inbound_lines WHERE id='GUARD-L5'");
    // 清理后迁移可继续，证明守卫只拦异常数据、不改结构。
    await c.db.run('DELETE FROM product_batches WHERE id IN (?,?)', [batchId, otherBatch]);
    await c.db.run("DELETE FROM master_products WHERE code='OTHER-P'");
    await c.db.run("DELETE FROM master_owners WHERE code='S0002'");
    await migrateUp(c.db);
    assert.ok(await c.db.get("SHOW COLUMNS FROM inbound_lines LIKE 'owner_code'"));
    assert.ok(await c.db.get("SHOW TABLES LIKE 'stock_buckets'"));
    console.log('P3_3B1_PREFLIGHT six-guards=pass zero-structure=pass');
  } finally {
    await c.dispose();
  }
});
