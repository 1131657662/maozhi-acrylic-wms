import assert from 'node:assert/strict';
import { test } from 'node:test';
import { randomUUID } from 'node:crypto';
import { createTestDatabase } from '../../../scripts/mysql/test-database.ts';
import { migrateDown, migrateUp } from '../src/db/migrate.ts';
import { seedDemo } from '../src/db/seed-test.ts';
import { stockReadTable } from '../src/db/schema-support.ts';

const lineTables = ['inbound_lines', 'outbound_lines'] as const;
const newColumns = {
  inbound_lines: ['batch_id', 'batch_no_snapshot', 'grade', 'measure_mode', 'piece_weights_json'],
  outbound_lines: ['batch_id', 'batch_no_snapshot', 'grade', 'measure_mode'],
} as const;

async function lineStructure(db: Awaited<ReturnType<typeof createTestDatabase>>['db']) {
  return Object.fromEntries(
    await Promise.all(lineTables.map(async (table) => [table, await db.get(`SHOW CREATE TABLE \`${table}\``)])),
  );
}

async function structuralCounts(db: Awaited<ReturnType<typeof createTestDatabase>>['db']) {
  const table = await stockReadTable(db);
  return db.get(`SELECT
    (SELECT COUNT(*) FROM ${table}) stock_rows,
    (SELECT COALESCE(SUM(packages),0) FROM ${table}) stock_packages,
    (SELECT COALESCE(SUM(weight_tonnes),0) FROM ${table}) stock_tonnes,
    (SELECT COUNT(*) FROM stock_journal) journal_rows,
    (SELECT COUNT(*) FROM inbound_receipts) inbound_docs,
    (SELECT COUNT(*) FROM inbound_lines) inbound_lines,
    (SELECT COUNT(*) FROM outbound_orders) outbound_docs,
    (SELECT COUNT(*) FROM outbound_lines) outbound_lines`);
}

/** 迁移前（041）直接造一张历史入库单，用于验证存量回填与 down 守卫。 */
async function insertLegacyInbound(db: Awaited<ReturnType<typeof createTestDatabase>>['db'], id: string) {
  await db.run(
    `INSERT INTO inbound_receipts(id,receipt_no,owner_code,warehouse_code,created_by,created_at,status,posting_state,business_date)
    VALUES(?,?,'DEMO-SUPPLIER','DEMO-WH','owner',UTC_TIMESTAMP(3),'confirmed','legacy','2026-11-20')`,
    [id, `LEGACY-${id}`],
  );
  await db.run(
    `INSERT INTO inbound_lines(id,receipt_id,product_code,packages,weight_tonnes) VALUES(?,?,'ACR-032',5,'1.5000')`,
    [`${id}-L1`, id],
  );
}

test('042 空库 up/down/up 结构一致，存量行回填 package_tonne、批次与等级为空', async () => {
  const context = await createTestDatabase('041_owner_roles');
  try {
    await seedDemo(context.db, 'test-only-password');
    await insertLegacyInbound(context.db, 'LEGACY-3A-EMPTY');
    const before = await structuralCounts(context.db);
    const outboundBefore = await context.db.all(
      'SELECT id,product_code,planned_packages,planned_weight_tonnes FROM outbound_lines ORDER BY id',
    );
    const inboundBefore = await context.db.all(
      'SELECT id,receipt_id,product_code,packages,weight_tonnes FROM inbound_lines ORDER BY id',
    );
    await migrateUp(context.db);
    // 结构：入库行 5 列、出库行 4 列；FK/索引/检查约束就位。
    for (const [table, columns] of Object.entries(newColumns)) {
      const rows = await context.db.all(
        `SELECT column_name AS name FROM information_schema.columns
        WHERE table_schema=DATABASE() AND table_name=? AND column_name IN (${columns.map(() => '?').join(',')})
        ORDER BY column_name`,
        [table, ...columns],
      );
      assert.deepEqual(rows.map((row) => row.name), [...columns].sort(), `${table} 新列缺失`);
    }
    const fks = await context.db.all(
      `SELECT constraint_name AS name FROM information_schema.table_constraints
      WHERE table_schema=DATABASE() AND constraint_type='FOREIGN KEY'
        AND constraint_name IN ('inbound_line_batch_fk','outbound_line_batch_fk') ORDER BY name`,
    );
    assert.deepEqual(fks.map((row) => row.name), ['inbound_line_batch_fk', 'outbound_line_batch_fk']);
    const checks = await context.db.all(
      `SELECT constraint_name AS name FROM information_schema.table_constraints
      WHERE table_schema=DATABASE() AND constraint_type='CHECK'
        AND constraint_name IN ('inbound_line_measure_mode_chk','outbound_line_measure_mode_chk',
          'inbound_line_grade_batch_chk','outbound_line_grade_batch_chk') ORDER BY name`,
    );
    assert.deepEqual(checks.map((row) => row.name), [
      'inbound_line_grade_batch_chk',
      'inbound_line_measure_mode_chk',
      'outbound_line_measure_mode_chk',
    ]);
    // 065（P13-WX D3/R3）只移除 outbound_lines 的“等级依附批次”约束；入库约束仍在。
    assert.equal(
      (await context.db.get(
        `SELECT constraint_name AS name FROM information_schema.table_constraints
         WHERE table_schema=DATABASE() AND constraint_type='CHECK'
           AND constraint_name='outbound_line_grade_batch_chk'`,
      ))?.name,
      undefined,
    );
    const indexes = await context.db.all(
      `SELECT DISTINCT index_name AS name FROM information_schema.statistics
      WHERE table_schema=DATABASE() AND index_name IN ('inbound_line_batch','outbound_line_batch') ORDER BY name`,
    );
    assert.deepEqual(indexes.map((row) => row.name), ['inbound_line_batch', 'outbound_line_batch']);
    // 存量回填：全部 package_tonne，批次/等级/件重为空；其它业务列与库存/流水计数不变。
    const backfill = await context.db.get(`SELECT
      (SELECT COUNT(*) FROM inbound_lines WHERE measure_mode<>'package_tonne') inbound_mode,
      (SELECT COUNT(*) FROM outbound_lines WHERE measure_mode<>'package_tonne') outbound_mode,
      (SELECT COUNT(*) FROM inbound_lines WHERE batch_id IS NOT NULL OR grade IS NOT NULL OR piece_weights_json IS NOT NULL) inbound_values,
      (SELECT COUNT(*) FROM outbound_lines WHERE batch_id IS NOT NULL OR grade IS NOT NULL) outbound_values`);
    assert.deepEqual(
      Object.fromEntries(Object.entries(backfill ?? {}).map(([key, value]) => [key, Number(value)])),
      { inbound_mode: 0, outbound_mode: 0, inbound_values: 0, outbound_values: 0 },
    );
    assert.deepEqual(await structuralCounts(context.db), before);
    assert.deepEqual(
      await context.db.all('SELECT id,product_code,planned_packages,planned_weight_tonnes FROM outbound_lines ORDER BY id'),
      outboundBefore,
    );
    assert.deepEqual(
      await context.db.all('SELECT id,receipt_id,product_code,packages,weight_tonnes FROM inbound_lines ORDER BY id'),
      inboundBefore,
    );
    const structureUp = await lineStructure(context.db);
    // down：无批次/等级/件重数据时允许回退并恢复结构，再 up 后表定义完全一致。
    // 047（桶层盘点）、046（桶更正证据）、045/044（桶层/行身份）与 043（作业清单）在 042 之上，先逐个回退再验证 042。
    await migrateDown(context.db); // 068 R1-F07 更正行非零约束放宽（空/无零差额行，结构回退）
    await migrateDown(context.db); // 067 R1-F05 结束行修订（空/仅原始快照且无 0/0 结束量，结构回退）
    await migrateDown(context.db); // 066 R1-F01 盘点快照货主（无新冻结 owner 证据，结构回退）
    await migrateDown(context.db); // 065 出库计划行仅指定等级（无仅等级数据，恢复 042 约束）
    await migrateDown(context.db); // 064 计费（空表、空柜型，结构回退）
    await migrateDown(context.db); // 063 B9 print (empty)
    await migrateDown(context.db); // 062 P24 目录（空结构回退）
    await migrateDown(context.db); // 061 P21 出库趟次柜号（空证据，结构回退）
    await migrateDown(context.db); // 060 P19 通用显示方案（空表、无重量来源）
    await migrateDown(context.db); // 059 P12-1 小程序绑定（空表）
    await migrateDown(context.db); // 058 P11 业务字典/导入扩展（空字典、旧 kind 任务）
    await migrateDown(context.db); // 057 P6-2 异常包规格快照（只删列）
    await migrateDown(context.db); // 056 P5-3 目录 owner 化（无货主目录/商品映射）
    await migrateDown(context.db); // 055 P5-3 货主作业设置（空表、无绑定）
    await migrateDown(context.db); // 054 P5-2 月单/趟级更正链（空表）
    await migrateDown(context.db); // 053 P5-1 趟次/计划变更（空证据，结构回退）
    await migrateDown(context.db); // 052 P5-0 发货行四态/盘盈货主（空证据，结构回退）
    await migrateDown(context.db); // 051 删除 stock 兼容视图（结构回退，保留物理表）
    await migrateDown(context.db); // 050 聚合表改名（结构回退，保留库存）
    await migrateDown(context.db); // 049 P3-0e（空表）
    await migrateDown(context.db); // 048 导入任务（空表）
    await migrateDown(context.db); // 047 桶层盘点
    await migrateDown(context.db); // 046 桶更正证据表
    await migrateDown(context.db); // 045 桶层/切换运行
    await migrateDown(context.db); // 044 行身份/桶基础表
    await migrateDown(context.db); // 043 作业清单
    await migrateDown(context.db); // 042 单据行批次/等级/计量模式/件重
    for (const table of lineTables)
      assert.equal(
        Number(
          (await context.db.get(
            "SELECT COUNT(*) AS n FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name=? AND column_name IN ('batch_id','batch_no_snapshot','grade','measure_mode','piece_weights_json')",
            [table],
          ))?.n,
        ),
        0,
      );
    assert.deepEqual(await structuralCounts(context.db), before);
    await migrateUp(context.db);
    assert.deepEqual(await lineStructure(context.db), structureUp);
    // 再次回退的前置检查：042 的 down 守卫只看单据行是否留有批次/等级/件重证据。
    assert.equal(
      (await context.db.get("SELECT state FROM schema_migrations WHERE id='042_line_batch_grade'"))?.state,
      'applied',
    );
  } finally {
    await context.dispose();
  }
});

test('042 单据行已有批次/等级/件重时拒绝回退并保留全部结构', async () => {
  const context = await createTestDatabase('041_owner_roles');
  try {
    await seedDemo(context.db, 'test-only-password');
    await insertLegacyInbound(context.db, 'LEGACY-3A-GUARD');
    await migrateUp(context.db);
    const product = (await context.db.get("SELECT id,owner_code FROM master_products WHERE code='ACR-032'"))!;
    const batchId = randomUUID();
    await context.db.run(
      `INSERT INTO product_batches(id,owner_code,product_id,batch_no,created_at,updated_at)
      VALUES(?,?,?,'B-GUARD-1',UTC_TIMESTAMP(3),UTC_TIMESTAMP(3))`,
      [batchId, String(product.owner_code), String(product.id)],
    );
    await context.db.run(
      `UPDATE inbound_lines SET batch_id=?,batch_no_snapshot='B-GUARD-1',grade='优等品',
        measure_mode='piece_weight',piece_weights_json='[150000,150000]' WHERE id='LEGACY-3A-GUARD-L1'`,
      [batchId],
    );
    const before = await structuralCounts(context.db);
    // 047/046/045/044/043 在 042 之上，先回退空表迁移，再验证 042 的 down 守卫。
    await migrateDown(context.db); // 068 R1-F07 更正行非零约束放宽（空/无零差额行，结构回退）
    await migrateDown(context.db); // 067 R1-F05 结束行修订（空/仅原始快照且无 0/0 结束量，结构回退）
    await migrateDown(context.db); // 066 R1-F01 盘点快照货主（无新冻结 owner 证据，结构回退）
    await migrateDown(context.db); // 065 出库计划行仅指定等级（无仅等级数据，恢复 042 约束）
    await migrateDown(context.db); // 064 计费（空表、空柜型，结构回退）
    await migrateDown(context.db); // 063 B9 print (empty)
    await migrateDown(context.db); // 062 P24 目录（空结构回退）
    await migrateDown(context.db); // 061 P21 出库趟次柜号（空证据，结构回退）
    await migrateDown(context.db); // 060 P19 通用显示方案（空表、无重量来源）
    await migrateDown(context.db); // 059 P12-1 小程序绑定（空表）
    await migrateDown(context.db); // 058 P11 业务字典/导入扩展（空字典、旧 kind 任务）
    await migrateDown(context.db); // 057 P6-2 异常包规格快照（只删列）
    await migrateDown(context.db); // 056 P5-3 目录 owner 化（无货主目录/商品映射）
    await migrateDown(context.db); // 055 P5-3 货主作业设置（空表、无绑定）
    await migrateDown(context.db); // 054 P5-2 月单/趟级更正链（空表）
    await migrateDown(context.db); // 053 P5-1 趟次/计划变更（空证据，结构回退）
    await migrateDown(context.db); // 052 P5-0 发货行四态/盘盈货主（空证据，结构回退）
    await migrateDown(context.db); // 051 删除 stock 兼容视图（结构回退，保留物理表）
    await migrateDown(context.db); // 050 聚合表改名（结构回退，保留库存）
    await migrateDown(context.db); // 049 P3-0e（空表）
    await migrateDown(context.db); // 048 导入任务（空表）
    await migrateDown(context.db); // 047 桶层盘点
    await migrateDown(context.db); // 046 桶更正证据表
    await migrateDown(context.db); // 045 桶层/切换运行
    await migrateDown(context.db); // 044 行身份/桶基础表
    await migrateDown(context.db); // 043 作业清单
    // 结构基线取 042 层（044 的行身份列已随 044 down 删除）。
    const structure = await lineStructure(context.db);
    await assert.rejects(migrateDown(context.db), /拒绝回退：单据行已有批次\/等级\/计量模式\/件重数据/);
    assert.deepEqual(await lineStructure(context.db), structure);
    assert.deepEqual(await structuralCounts(context.db), before);
    assert.equal(
      (await context.db.get("SELECT state FROM schema_migrations WHERE id='042_line_batch_grade'"))?.state,
      'applied',
    );
    // 清掉业务证据后允许回退；行数据本身保留（只删新列）。
    await context.db.run(
      `UPDATE inbound_lines SET batch_id=NULL,batch_no_snapshot=NULL,grade=NULL,
        measure_mode='package_tonne',piece_weights_json=NULL WHERE id='LEGACY-3A-GUARD-L1'`,
    );
    await migrateDown(context.db);
    assert.deepEqual(
      await context.db.get('SELECT id,receipt_id,product_code,packages,weight_tonnes FROM inbound_lines'),
      { id: 'LEGACY-3A-GUARD-L1', receipt_id: 'LEGACY-3A-GUARD', product_code: 'ACR-032', packages: 5, weight_tonnes: '1.5000' },
    );
    assert.deepEqual(await structuralCounts(context.db), before);
  } finally {
    await context.dispose();
  }
});

test('042/065 库层约束：非法计量模式与悬空批次被拒绝；入库仍等级依附批次，出库计划行允许仅指定等级', async () => {
  const context = await createTestDatabase();
  try {
    await seedDemo(context.db, 'test-only-password');
    const product = (await context.db.get("SELECT id,owner_code FROM master_products WHERE code='ACR-032'"))!;
    await context.db.run(
      `INSERT INTO product_batches(id,owner_code,product_id,batch_no,created_at,updated_at)
      VALUES(?,?,?,'B-CONSTRAINT-1',UTC_TIMESTAMP(3),UTC_TIMESTAMP(3))`,
      ['B-CONSTRAINT-1', String(product.owner_code), String(product.id)],
    );
    await context.db.run(
      `INSERT INTO inbound_receipts(id,receipt_no,owner_code,warehouse_code,created_by,created_at,status,posting_state)
      VALUES('CONSTRAINT-DOC','CONSTRAINT-DOC','DEMO-SUPPLIER','DEMO-WH','owner',UTC_TIMESTAMP(3),'pending','pending')`,
    );
    await assert.rejects(
      context.db.run(
        `INSERT INTO inbound_lines
          (id,receipt_id,owner_code,product_code,product_id,packages,weight_tonnes,measure_mode)
        VALUES('CONSTRAINT-L1','CONSTRAINT-DOC','DEMO-SUPPLIER','ACR-032',
          (SELECT id FROM master_products WHERE code='ACR-032'),1,'0.1000','bogus')`,
      ),
      /check constraint/i,
    );
    await assert.rejects(
      context.db.run(
        `INSERT INTO inbound_lines
          (id,receipt_id,owner_code,product_code,product_id,packages,weight_tonnes,batch_id)
        VALUES('CONSTRAINT-L2','CONSTRAINT-DOC','DEMO-SUPPLIER','ACR-032',
          (SELECT id FROM master_products WHERE code='ACR-032'),1,'0.1000',?)`,
        [randomUUID()],
      ),
      /foreign key/i,
    );
    // 入库仍等级依附批次：库层 CHECK 拒绝「有等级但无批次」。
    await assert.rejects(
      context.db.run(
        `INSERT INTO inbound_lines
          (id,receipt_id,owner_code,product_code,product_id,packages,weight_tonnes,grade)
        VALUES('CONSTRAINT-L4','CONSTRAINT-DOC','DEMO-SUPPLIER','ACR-032',
          (SELECT id FROM master_products WHERE code='ACR-032'),1,'0.1000','合格品')`,
      ),
      /check constraint/i,
    );
    await context.db.run(
      `INSERT INTO outbound_orders(id,order_no,customer_name,customer_code,owner_code,warehouse_code,vehicle_no,created_at)
      VALUES('CONSTRAINT-OUT','CONSTRAINT-OUT','合成客户 1','DEMO-CUST-1','DEMO-SUPPLIER','DEMO-WH','约束车辆',UTC_TIMESTAMP(3))`,
    );
    // 065 仅放宽 outbound_lines：仅指定等级（无批次）的出库计划行可真实落库。
    await context.db.run(
      `INSERT INTO outbound_lines
        (id,order_id,owner_code,product_code,product_id,product_name,planned_packages,planned_weight_tonnes,grade)
      VALUES('CONSTRAINT-L5','CONSTRAINT-OUT','DEMO-SUPPLIER','ACR-032',
        (SELECT id FROM master_products WHERE code='ACR-032'),'腈纶原料 · 合成样本',1,'0.1000','合格品')`,
    );
    const gradeOnlyLine = await context.db.get(
      "SELECT batch_id AS batchId,grade FROM outbound_lines WHERE id='CONSTRAINT-L5'",
    );
    assert.deepEqual(gradeOnlyLine, { batchId: null, grade: '合格品' });
    // 反向确认：inbound 的约束仍在（仅放宽出库，不动入库/桶/事实表）。
    assert.equal(
      (await context.db.get(
        `SELECT constraint_name AS name FROM information_schema.table_constraints
         WHERE table_schema=DATABASE() AND constraint_type='CHECK'
           AND table_name='inbound_lines' AND constraint_name='inbound_line_grade_batch_chk'`,
      ))?.name,
      'inbound_line_grade_batch_chk',
    );
    // 合法批次引用可写入，且批号快照是普通文本（批次改批号不回写单据）。
    await context.db.run(
      `INSERT INTO inbound_lines
        (id,receipt_id,owner_code,product_code,product_id,packages,weight_tonnes,batch_id,batch_no_snapshot,
         grade,measure_mode,piece_weights_json)
      VALUES('CONSTRAINT-L3','CONSTRAINT-DOC','DEMO-SUPPLIER','ACR-032',
        (SELECT id FROM master_products WHERE code='ACR-032'),2,'0.3000',?,'B-CONSTRAINT-1','合格品',
        'piece_weight','[150000,150000]')`,
      ['B-CONSTRAINT-1'],
    );
    assert.deepEqual(await context.db.get("SELECT measure_mode,batch_no_snapshot FROM inbound_lines WHERE id='CONSTRAINT-L3'"), {
      measure_mode: 'piece_weight',
      batch_no_snapshot: 'B-CONSTRAINT-1',
    });
  } finally {
    await context.dispose();
  }
});

test('065 仅放宽 outbound_lines：up 移除出库等级依附批次约束、入库仍拒绝；down 有仅等级行拒绝回退，清空后恢复约束', async () => {
  const context = await createTestDatabase('062_p24_barcode_catalog');
  try {
    await seedDemo(context.db, 'test-only-password');
    const checkNames = async () =>
      (
        await context.db.all(
          `SELECT constraint_name AS name FROM information_schema.table_constraints
           WHERE table_schema=DATABASE() AND constraint_type='CHECK'
             AND constraint_name IN ('inbound_line_grade_batch_chk','outbound_line_grade_batch_chk')
           ORDER BY name`,
        )
      ).map((row) => row.name);
    // 062 旧库：042 的两条等级依附批次约束都还在。
    assert.deepEqual(await checkNames(), ['inbound_line_grade_batch_chk', 'outbound_line_grade_batch_chk']);
    await migrateUp(context.db);
    assert.equal(
      (await context.db.get("SELECT state FROM schema_migrations WHERE id='065_outbound_line_grade_only'"))?.state,
      'applied',
    );
    // 只移除 outbound 约束；入库约束保持不变。
    assert.deepEqual(await checkNames(), ['inbound_line_grade_batch_chk']);
    // 整合后 065 之后还有 066–068；migrateDown 每次只回退一个迁移。
    // 空库下 066/067/068 的守卫均无证据，先退回 068→067→066，使下一步真正命中 065 守卫。
    for (const id of [
      '068_correction_net_zero',
      '067_outbound_line_closure_revisions',
      '066_stocktake_owner',
    ]) {
      await migrateDown(context.db);
      assert.equal(await context.db.get('SELECT id FROM schema_migrations WHERE id=?', [id]), undefined);
    }
    // 出库计划行：仅指定等级（batch_id 为空、grade 非空）真实落库成功。
    await context.db.run(
      `INSERT INTO outbound_lines
        (id,order_id,owner_code,product_code,product_id,product_name,measure_mode,batch_id,batch_no_snapshot,
         grade,planned_packages,planned_weight_tonnes,line_position)
      VALUES('063-GRADE-ONLY','DEMO-001','DEMO-SUPPLIER','ACR-032',
        (SELECT id FROM master_products WHERE code='ACR-032'),'腈纶原料 · 合成样本','piece_weight',NULL,NULL,
        '优等品',1,'0.3050',99)`,
    );
    assert.deepEqual(
      await context.db.get("SELECT batch_id AS batchId,batch_no_snapshot AS batchNo,grade FROM outbound_lines WHERE id='063-GRADE-ONLY'"),
      { batchId: null, batchNo: null, grade: '优等品' },
    );
    // 入库仍拒绝“有等级无批次”（约束未被放宽）。
    await context.db.run(
      `INSERT INTO inbound_receipts(id,receipt_no,owner_code,warehouse_code,created_by,created_at,status,posting_state)
      VALUES('063-IN','063-IN','DEMO-SUPPLIER','DEMO-WH','owner',UTC_TIMESTAMP(3),'pending','pending')`,
    );
    await assert.rejects(
      context.db.run(
        `INSERT INTO inbound_lines
          (id,receipt_id,owner_code,product_code,product_id,packages,weight_tonnes,grade)
        VALUES('063-IN-L1','063-IN','DEMO-SUPPLIER','ACR-032',
          (SELECT id FROM master_products WHERE code='ACR-032'),1,'0.1000','优等品')`,
      ),
      /check constraint/i,
    );
    // 有仅等级出库行时 down 被守卫拒绝，结构/迁移状态保留（不删业务证据）。
    await assert.rejects(
      migrateDown(context.db),
      /拒绝回退：出库计划行存在仅指定等级（无批次）数据，禁止恢复等级依附批次约束/,
    );
    assert.deepEqual(await checkNames(), ['inbound_line_grade_batch_chk']);
    assert.equal(
      (await context.db.get("SELECT state FROM schema_migrations WHERE id='065_outbound_line_grade_only'"))?.state,
      'applied',
    );
    // 清空仅等级业务证据后允许 down：恢复 042 出库约束，入库约束不动；再 up 仍只移除出库约束。
    await context.db.run("UPDATE outbound_lines SET grade=NULL WHERE id='063-GRADE-ONLY'");
    await migrateDown(context.db);
    assert.equal(
      await context.db.get("SELECT id FROM schema_migrations WHERE id='065_outbound_line_grade_only'"),
      undefined,
    );
    assert.deepEqual(await checkNames(), ['inbound_line_grade_batch_chk', 'outbound_line_grade_batch_chk']);
    await assert.rejects(
      context.db.run("UPDATE outbound_lines SET grade='优等品' WHERE id='063-GRADE-ONLY'"),
      /check constraint/i,
    );
    await migrateUp(context.db);
    assert.deepEqual(await checkNames(), ['inbound_line_grade_batch_chk']);
    assert.equal(
      (await context.db.get("SELECT state FROM schema_migrations WHERE id='065_outbound_line_grade_only'"))?.state,
      'applied',
    );
    console.log('P13_065 up=outbound_only_down_guard=ok down=restore_up=remove');
  } finally {
    await context.dispose();
  }
});
