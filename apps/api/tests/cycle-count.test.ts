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

const today = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Shanghai',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
}).format(new Date());
const id = (prefix = '') => `${prefix}${randomUUID()}`;
async function stockRow(db: Awaited<ReturnType<typeof fixture>>['db'], productCode: string) {
  return db.get(
    "SELECT packages,weight_tonnes FROM stock WHERE warehouse_code='DEMO-WH' AND product_code=? AND source_del_flag=0",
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
    await db.run("UPDATE stock SET rough_area='A区' WHERE product_code='ACR-032' AND source_del_flag=0");
    const priorJournal = Number((await db.get('SELECT COUNT(*) AS n FROM stock_journal'))?.n);

    const created = await createCycleCount(
      db,
      { warehouseCode: 'DEMO-WH', cycleType: 'monthly', scopeKind: 'area', scopeArea: 'A区', businessDate: today },
      id(),
      actor,
    );
    assert.equal(created.inventoryLayer, 'aggregate');
    assert.equal(created.lineCount, 1);
    assert.equal(created.lockedCellCount, 1);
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
    await db.run("UPDATE stock SET packages=9 WHERE warehouse_code='DEMO-WH' AND product_code='ACR-032' AND source_del_flag=0");
    await assert.rejects(
      postCycleCount(db, {
        id: drift.id,
        input: { expectedToken: driftPreview.token, expectedRevision: driftPreview.cycleCount.revision, reason: '漂移回写' },
        key: id(),
        actor,
      }),
      /禁止覆盖|已变化/,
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
