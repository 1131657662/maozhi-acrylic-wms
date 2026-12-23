import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { fixture, actor } from './fixture.ts';
import { newReceipt } from './numbering-fixture.ts';
import { createInbound } from '../src/features/inbound/create.ts';
import { confirmInbound } from '../src/features/inbound/confirm.ts';
import { createStocktake } from '../src/features/stocktake/create.ts';
import { createCycleCount } from '../src/features/cycle-count/create.ts';
import { cycleCountPreview } from '../src/features/cycle-count/preview.ts';
import { postCycleCount } from '../src/features/cycle-count/post.ts';
import { saveCycleReading } from '../src/features/cycle-count/readings.ts';
import { voidCycleCount } from '../src/features/cycle-count/void.ts';
import { cycleCountLines, getCycleCount, listCycleCounts } from '../src/features/cycle-count/read-model.ts';
import { createTestDatabase } from '../../../scripts/mysql/test-database.ts';
import { seedDemo } from '../src/db/seed-test.ts';
import { stockReadTable } from '../src/db/schema-support.ts';
import { insertStockRows } from '../../../scripts/stock-fixture.ts';

const today = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Shanghai',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
}).format(new Date());
const id = (prefix = '') => `${prefix}${randomUUID()}`;
async function stockRow(db: Awaited<ReturnType<typeof fixture>>['db'], productCode: string) {
  const table = await stockReadTable(db);
  return db.get(
    `SELECT packages,weight_tonnes FROM ${table} WHERE warehouse_code='DEMO-WH' AND product_code=? AND source_del_flag=0`,
    [productCode],
  );
}
async function addProduct(db: Awaited<ReturnType<typeof fixture>>['db'], code: string, eligible = 1) {
  const owner = (await db.get("SELECT owner_code FROM master_products WHERE code='ACR-032'"))!.owner_code;
  await db.run(
    `INSERT INTO master_products(code,id,owner_code,name,model,active,created_at,updated_at,source_kind,source_del_flag,inventory_eligible)
     VALUES(?,?,?,?,'P3E',1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3),'erp-product',0,?)`,
    [code, randomUUID(), String(owner), code, eligible],
  );
  return String(owner);
}

test('P3-0e 循环盘点（聚合层）：抽盘建单只锁抽中的库存格、不锁全仓、差异只写差异行、零账面盘盈与作废/漂移', async () => {
  const { db, dispose } = await fixture();
  try {
    const owner = await addProduct(db, 'ACR-P3E-B');
    await db.run("UPDATE stock_aggregate SET rough_area='A区' WHERE product_code='ACR-032' AND source_del_flag=0");
    const priorJournal = Number((await db.get('SELECT COUNT(*) AS n FROM stock_journal'))?.n);

    const created = await createCycleCount(
      db,
      { warehouseCode: 'DEMO-WH', cycleType: 'monthly', scopeKind: 'area', scopeArea: 'A区', businessDate: today },
      id(),
      actor,
    );
    assert.equal(created.inventoryLayer, 'aggregate');
    assert.match(created.number, /^XPD-\d{8}-[A-F0-9]{10}$/);
    assert.equal(created.lineCount, 1);
    assert.equal(created.lockedCellCount, 1);
    // F3：建单审计补齐层/抽盘区域/比例/锁定格数。
    const createAudit = await db.get(
      "SELECT after_json FROM operation_log WHERE action='cycle_count.create' AND target_id=?",
      [created.id],
    );
    const createAfter = JSON.parse(String(createAudit?.after_json));
    for (const key of ['inventoryLayer', 'scopeArea', 'samplePercent', 'lockedCellCount'])
      assert.ok(key in createAfter, `建单审计缺少 ${key}`);
  assert.equal(createAfter.inventoryLayer, '按包数和吨数盘点');
    assert.equal(await db.get('SELECT 1 FROM stocktake_windows LIMIT 1'), undefined, '循环盘点不写整仓窗口');

    // 同仓只允许一张进行中循环盘点；全仓盘点与其互斥。
    await assert.rejects(
      createCycleCount(db, { warehouseCode: 'DEMO-WH', cycleType: 'weekly', scopeKind: 'products', productCodes: ['ACR-032'] }, id(), actor),
      /已有进行中的循环盘点/,
    );
    await assert.rejects(createStocktake(db, { warehouseCode: 'DEMO-WH' }, id(), actor), /循环盘点/);

    // 被锁格聚合确认 409；同仓其他商品聚合确认成功（不锁全仓）。
    const receipt = await createInbound(db, newReceipt(), id(), actor);
    await assert.rejects(confirmInbound(db, receipt.id, id(), actor), /循环盘点/);
    const other = await createInbound(
      db,
      { ...newReceipt(), lines: [{ productCode: 'ACR-P3E-B', packages: 1, weightGrams: 302500 }] },
      id(),
      actor,
    );
    assert.equal((await confirmInbound(db, other.id, id(), actor)).status, 'confirmed');

    // 读数、预览、回写：6→5 包，1.8→1.5 吨。
    const line = (await cycleCountLines(db, created.id, {
      page: 1,
      pageSize: 20,
      keyword: '',
    })).items[0]!;
    assert.equal(line.ownerCode, 'DEMO-SUPPLIER');
    await saveCycleReading(db, {
      id: created.id,
      input: { ownerCode: line.ownerCode, productCode: line.productCode, actual: { packages: 5, weightGrams: 1_500_000 }, expectedRevision: 0 },
      key: id(),
      actor,
    });
    const preview = await cycleCountPreview(db, created.id);
    assert.deepEqual(preview.blockers, []);
    assert.equal(preview.cycleCount.changedCount, 1);
    const posted = await postCycleCount(db, {
      id: created.id,
      input: { expectedToken: preview.token, expectedRevision: preview.cycleCount.revision, reason: '抽盘差异确认' },
      key: id(),
      actor,
    });
    assert.equal(posted.status, 'completed');
    assert.deepEqual(await stockRow(db, 'ACR-032'), { packages: 5, weight_tonnes: '1.5000' });
    assert.equal(Number((await db.get('SELECT COUNT(*) AS n FROM stock_journal'))?.n), priorJournal + 2, '含另一商品入库 1 条 + 差异 1 条');
    const journal = await db.get(
      `SELECT j.packages_delta,j.tonnes_delta,j.packages_before,j.packages_after,o.operation_type,o.reason,j.effective_date
       FROM stock_journal j JOIN inventory_operations o ON o.id=j.operation_id
       WHERE o.operation_type='stocktake.post' AND o.target_id=?`,
      [created.id],
    );
    assert.equal(Number(journal?.packages_delta), -1);
    assert.equal(String(journal?.tonnes_delta), '-0.3000');
    assert.match(String(journal?.reason), new RegExp(`^循环盘点 ${created.number}：`));
    assert.equal(Number((await db.get('SELECT COUNT(*) AS n FROM cycle_count_cells WHERE cycle_count_id=? AND released_at IS NULL', [created.id]))?.n), 0);
    await confirmInbound(db, (await createInbound(db, newReceipt(), id(), actor)).id, id(), actor);

    // 零账面指定商品盘盈：插入库存行并写差异流水。
    await addProduct(db, 'ACR-P3E-ZERO');
    const zero = await createCycleCount(
      db,
      { warehouseCode: 'DEMO-WH', cycleType: 'monthly', scopeKind: 'products', productCodes: ['ACR-P3E-ZERO'], businessDate: today },
      id(),
      actor,
    );
    assert.equal(zero.lineCount, 1);
    await saveCycleReading(db, {
      id: zero.id,
      input: { ownerCode: owner, productCode: 'ACR-P3E-ZERO', actual: { packages: 2, weightGrams: 600_000 }, expectedRevision: 0 },
      key: id(),
      actor,
    });
    const zeroPreview = await cycleCountPreview(db, zero.id);
    assert.equal(zeroPreview.cycleCount.changedCount, 1);
    await postCycleCount(db, {
      id: zero.id,
      input: { expectedToken: zeroPreview.token, expectedRevision: zeroPreview.cycleCount.revision, reason: '发现未入账' },
      key: id(),
      actor,
    });
    assert.deepEqual(await stockRow(db, 'ACR-P3E-ZERO'), { packages: 2, weight_tonnes: '0.6000' });

    // 作废释放库存格且不改库存。
    const beforeVoid = await stockRow(db, 'ACR-032');
    const toVoid = await createCycleCount(
      db,
      { warehouseCode: 'DEMO-WH', cycleType: 'weekly', scopeKind: 'products', productCodes: ['ACR-032'], businessDate: today },
      id(),
      actor,
    );
    const voided = await voidCycleCount(db, { id: toVoid.id, input: { expectedRevision: 0, reason: '盘点范围调整' }, key: id(), actor });
    assert.equal(voided.status, 'voided');
    assert.deepEqual(await stockRow(db, 'ACR-032'), beforeVoid);
    assert.equal(Number((await db.get('SELECT COUNT(*) AS n FROM cycle_count_cells WHERE cycle_count_id=? AND released_at IS NULL', [toVoid.id]))?.n), 0);

    // 漂移：抽盘期间库存被外部修改 → 回写 409 零写入。
    const drift = await createCycleCount(
      db,
      { warehouseCode: 'DEMO-WH', cycleType: 'weekly', scopeKind: 'products', productCodes: ['ACR-032'], businessDate: today },
      id(),
      actor,
    );
    const driftLine = (await cycleCountLines(db, drift.id, { page: 1, pageSize: 20, keyword: '' })).items[0]!;
    await saveCycleReading(db, {
      id: drift.id,
      input: { ownerCode: driftLine.ownerCode, productCode: driftLine.productCode, actual: { packages: 4, weightGrams: 1_200_000 }, expectedRevision: 0 },
      key: id(),
      actor,
    });
    const driftPreview = await cycleCountPreview(db, drift.id);
    const journalBefore = Number((await db.get('SELECT COUNT(*) AS n FROM stock_journal'))?.n);
    await db.run("UPDATE stock_aggregate SET packages=9 WHERE warehouse_code='DEMO-WH' AND product_code='ACR-032' AND source_del_flag=0");
    await assert.rejects(
      postCycleCount(db, {
        id: drift.id,
        input: { expectedToken: driftPreview.token, expectedRevision: driftPreview.cycleCount.revision, reason: '漂移回写' },
        key: id(),
        actor,
      }),
    /外部修改|暂不能按实盘结果更新库存/,
    );
    assert.equal(Number((await db.get('SELECT COUNT(*) AS n FROM stock_journal'))?.n), journalBefore);
    assert.equal((await getCycleCount(db, drift.id)).status, 'counting');
    const list = await listCycleCounts(db, { page: 1, pageSize: 50, keyword: '' });
    assert.ok(list.total >= 4);
    console.log('P3_0E_CYCLE aggregate: lock_cell_only=pass full_warehouse_free=pass diff_only=pass zero_book=pass void=pass drift=409');
  } finally {
    await dispose();
  }
});

test('P3-0e F1：048 库循环盘点四个读接口 409 SCHEMA_NOT_MIGRATED，不 500', async () => {
  const c = await createTestDatabase('048_master_import_jobs');
  try {
    await seedDemo(c.db, 'test-only-password');
    const query = { page: 1, pageSize: 20, keyword: '' };
  await assert.rejects(listCycleCounts(c.db, query), /当前系统还需完成升级后才能使用循环盘点功能/);
  await assert.rejects(getCycleCount(c.db, randomUUID()), /当前系统还需完成升级后才能使用循环盘点功能/);
  await assert.rejects(cycleCountLines(c.db, randomUUID(), query), /当前系统还需完成升级后才能使用循环盘点功能/);
  await assert.rejects(cycleCountPreview(c.db, randomUUID()), /当前系统还需完成升级后才能使用循环盘点功能/);
    console.log('P3_0E_F1 old_db_reads=409 fail_closed');
  } finally {
    await c.dispose();
  }
});

test('P3-0e F2：聚合循环盘点回写有影子切换时 409 零写入（assertNoShadowSwitch backstop）', async () => {
  const { db, dispose } = await fixture();
  try {
    await db.run("UPDATE stock_aggregate SET rough_area='A区' WHERE product_code='ACR-032' AND source_del_flag=0");
    const created = await createCycleCount(
      db,
      { warehouseCode: 'DEMO-WH', cycleType: 'monthly', scopeKind: 'area', scopeArea: 'A区', businessDate: today },
      id(),
      actor,
    );
    const line = (await cycleCountLines(db, created.id, { page: 1, pageSize: 20, keyword: '' })).items[0]!;
    await saveCycleReading(db, {
      id: created.id,
      input: { ownerCode: line.ownerCode, productCode: line.productCode, actual: { packages: 5, weightGrams: 1_500_000 }, expectedRevision: 0 },
      key: id(),
      actor,
    });
    const product = (await db.get("SELECT id,owner_code FROM master_products WHERE code='ACR-032'"))!;
    const runId = randomUUID();
    await db.run(
      `INSERT INTO stock_bucket_switch_runs(id,warehouse_code,owner_code,product_id,source_del_flag,
        expected_packages,expected_tonnes,journal_watermark,status,created_by,created_at)
       VALUES(?,'DEMO-WH',?,?,0,6,1.8000,0,'shadow','owner',UTC_TIMESTAMP(3))`,
      [runId, String(product.owner_code), String(product.id)],
    );
    const preview = await cycleCountPreview(db, created.id);
    const journalBefore = Number((await db.get('SELECT COUNT(*) AS n FROM stock_journal'))?.n);
    await assert.rejects(
      postCycleCount(db, {
        id: created.id,
        input: { expectedToken: preview.token, expectedRevision: preview.cycleCount.revision, reason: '影子期回写' },
        key: id(),
        actor,
      }),
    /改为按件重管理|核对切换进度/,
    );
    assert.equal(Number((await db.get('SELECT COUNT(*) AS n FROM stock_journal'))?.n), journalBefore);
    assert.equal((await getCycleCount(db, created.id)).status, 'counting');
    await db.run('DELETE FROM stock_bucket_switch_runs WHERE id=?', [runId]);
    console.log('P3_0E_F2 shadow_backstop=409 zero_write');
  } finally {
    await dispose();
  }
});

test('P3-0e F4：预览阻断商品失效与当前月关账；post 均 409 零写入', async () => {
  const { db, dispose } = await fixture();
  try {
    await db.run("UPDATE stock_aggregate SET rough_area='A区' WHERE product_code='ACR-032' AND source_del_flag=0");
    const created = await createCycleCount(
      db,
      { warehouseCode: 'DEMO-WH', cycleType: 'monthly', scopeKind: 'area', scopeArea: 'A区', businessDate: today },
      id(),
      actor,
    );
    const line = (await cycleCountLines(db, created.id, { page: 1, pageSize: 20, keyword: '' })).items[0]!;
    await saveCycleReading(db, {
      id: created.id,
      input: { ownerCode: line.ownerCode, productCode: line.productCode, actual: { packages: 5, weightGrams: 1_500_000 }, expectedRevision: 0 },
      key: id(),
      actor,
    });
    const journalBefore = Number((await db.get('SELECT COUNT(*) AS n FROM stock_journal'))?.n);
    await db.run("UPDATE master_products SET inventory_eligible=0 WHERE code='ACR-032'");
    const invalid = await cycleCountPreview(db, created.id);
    assert.ok(invalid.blockers.some((blocker) => blocker.code === 'CYCLE_COUNT_PRODUCT_INVALID'));
    await assert.rejects(
      postCycleCount(db, {
        id: created.id,
        input: { expectedToken: invalid.token, expectedRevision: invalid.cycleCount.revision, reason: '商品失效' },
        key: id(),
        actor,
      }),
      /商品已停用|库存资格/,
    );
    await db.run("UPDATE master_products SET inventory_eligible=1 WHERE code='ACR-032'");
    const period = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Shanghai',
      year: 'numeric',
      month: '2-digit',
    }).format(new Date());
    await db.run(
      `INSERT INTO accounting_periods(period,status,closed_at,closed_by,version,created_at,updated_at)
       VALUES(?,'closed',UTC_TIMESTAMP(3),'owner',1,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3))`,
      [period],
    );
    const closed = await cycleCountPreview(db, created.id);
    assert.ok(closed.blockers.some((blocker) => blocker.code === 'PERIOD_CLOSED'));
    await assert.rejects(
      postCycleCount(db, {
        id: created.id,
        input: { expectedToken: closed.token, expectedRevision: closed.cycleCount.revision, reason: '关账月回写' },
        key: id(),
        actor,
      }),
      /已关账/,
    );
    assert.equal(Number((await db.get('SELECT COUNT(*) AS n FROM stock_journal'))?.n), journalBefore);
    await db.run('DELETE FROM accounting_periods WHERE period=?', [period]);
    console.log('P3_0E_F4 blockers=product_invalid+period_closed post=409 zero_write');
  } finally {
    await dispose();
  }
});

test('P17-D1 循环盘点 8 行/已录 4/差异 2：未盘筛 4、差异筛 2；统计与回写恒为整单', async () => {
  const { db, dispose } = await fixture();
  try {
    const codes = ['P17-CYC-A', 'P17-CYC-B', 'P17-CYC-C', 'P17-CYC-D', 'P17-CYC-E', 'P17-CYC-F', 'P17-CYC-G', 'P17-CYC-H'];
    for (const code of codes) await addProduct(db, code);
    await insertStockRows(
      db,
      codes.map((code) => ({ warehouseCode: 'DEMO-WH', productCode: code, packages: 2, tonnes: '0.6050' })),
    );
    const created = await createCycleCount(
      db,
      { warehouseCode: 'DEMO-WH', cycleType: 'monthly', scopeKind: 'products', productCodes: codes, businessDate: today },
      id(),
      actor,
    );
    assert.equal(created.lineCount, 8);
    assert.equal(created.recordedCount, 0);
    assert.equal(created.unrecordedCount, 8);
    const all = await cycleCountLines(db, created.id, { page: 1, pageSize: 20, keyword: '' });
    assert.equal(all.filteredTotal, 8);
    assert.equal(
      (await cycleCountLines(db, created.id, { page: 1, pageSize: 20, keyword: '', filter: 'unrecorded' }))
        .filteredTotal,
      8,
    );
    assert.equal(
      (await cycleCountLines(db, created.id, { page: 1, pageSize: 20, keyword: '', filter: 'changed' }))
        .filteredTotal,
      0,
    );
    const byProduct = new Map(all.items.map((line) => [line.productCode, line]));
    const readings: [string, { packages: number; weightGrams: number }][] = [
      ['P17-CYC-A', { packages: 3, weightGrams: 907_500 }],
      ['P17-CYC-B', { packages: 1, weightGrams: 302_500 }],
      ['P17-CYC-C', { packages: 2, weightGrams: 605_000 }],
      ['P17-CYC-D', { packages: 2, weightGrams: 605_000 }],
    ];
    for (const [code, actual] of readings)
      await saveCycleReading(db, {
        id: created.id,
        input: {
          ownerCode: byProduct.get(code)!.ownerCode,
          productCode: code,
          actual,
          expectedRevision: 0,
        },
        key: id(),
        actor,
      });
    const header = await getCycleCount(db, created.id);
    assert.deepEqual(
      [header.lineCount, header.recordedCount, header.unrecordedCount, header.changedCount],
      [8, 4, 4, 2],
      '筛选不改变整单统计',
    );
    const unrecorded = await cycleCountLines(db, created.id, {
      page: 1,
      pageSize: 20,
      keyword: '',
      filter: 'unrecorded',
    });
    assert.deepEqual(
      unrecorded.items.map((line) => line.productCode),
      ['P17-CYC-E', 'P17-CYC-F', 'P17-CYC-G', 'P17-CYC-H'],
    );
    assert.equal(unrecorded.filteredTotal, 4);
    const changed = await cycleCountLines(db, created.id, {
      page: 1,
      pageSize: 20,
      keyword: '',
      filter: 'changed',
    });
    assert.deepEqual(
      changed.items.map((line) => [line.productCode, line.packagesDelta]),
      [
        ['P17-CYC-A', 1],
        ['P17-CYC-B', -1],
      ],
      '净差异不能替代差异行数',
    );
    assert.equal(changed.filteredTotal, 2);
    assert.equal(
      (
        await cycleCountLines(db, created.id, {
          page: 1,
          pageSize: 20,
          keyword: 'P17-CYC-E',
          filter: 'unrecorded',
        })
      ).filteredTotal,
      1,
      'keyword 与 filter 同时生效',
    );
    for (const code of ['P17-CYC-E', 'P17-CYC-F', 'P17-CYC-G', 'P17-CYC-H'])
      await saveCycleReading(db, {
        id: created.id,
        input: {
          ownerCode: byProduct.get(code)!.ownerCode,
          productCode: code,
          actual: { packages: 2, weightGrams: 605_000 },
          expectedRevision: 0,
        },
        key: id(),
        actor,
      });
    const preview = await cycleCountPreview(db, created.id);
    assert.deepEqual(preview.blockers, []);
    assert.equal(preview.cycleCount.lineCount, 8);
    assert.equal(preview.cycleCount.recordedCount, 8);
    assert.equal(preview.cycleCount.changedCount, 2);
    const posted = await postCycleCount(db, {
      id: created.id,
      input: { expectedToken: preview.token, expectedRevision: preview.cycleCount.revision, reason: 'P17 整单回写' },
      key: id(),
      actor,
    });
    assert.equal(posted.status, 'completed');
    const journals = await db.all(
      `SELECT j.product_code,j.packages_delta FROM stock_journal j
       JOIN inventory_operations o ON o.id=j.operation_id
       WHERE o.operation_type='stocktake.post' AND o.target_id=? ORDER BY j.product_code`,
      [created.id],
    );
    assert.deepEqual(
      journals.map((row) => [row.product_code, Number(row.packages_delta)]),
      [
        ['P17-CYC-A', 1],
        ['P17-CYC-B', -1],
      ],
      '筛选不改变回写范围：只写两条差异行',
    );
    assert.equal(
      (await cycleCountLines(db, created.id, { page: 1, pageSize: 20, keyword: '', filter: 'all' })).filteredTotal,
      8,
    );
    console.log('P17_D1 lines=8 recorded=4 unrecorded_filter=4 changed_filter=2 whole=8/4/4/2 post_rows=2');
  } finally {
    await dispose();
  }
});
