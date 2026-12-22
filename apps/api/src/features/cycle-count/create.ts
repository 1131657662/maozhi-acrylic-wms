import { randomUUID } from 'node:crypto';
import {
  createCycleCountSchema,
  cycleCountRowSchema,
  CYCLE_COUNT_MAX_LINES,
  shanghaiToday,
  type CycleCountPayload,
} from '@wms/contracts';
import type { Database } from '../../db/mysql.ts';
import { stockReadTable } from '../../db/schema-support.ts';
import { p3_0eReady } from '../../db/schema-support.ts';
import { audit, type Actor } from '../../shared/audit.ts';
import { AppError, ensureStatus } from '../../shared/errors.ts';
import { hash } from '../../shared/hash.ts';
import { replayCommand, saveCommand } from '../../shared/idempotency.ts';
import { lockInventoryWriter } from '../inventory/operation.ts';
import { activeMaster } from '../master-data/catalogs.ts';
import { assertNoActiveCycleCount, assertNoWarehouseStocktake } from './guard.ts';
import { getCycleCount } from './read-model.ts';

const notMigrated = () =>
  new AppError('SCHEMA_NOT_MIGRATED', '当前系统还需完成升级后才能使用循环盘点功能，请联系管理员处理。', 409);

async function validateProducts(db: Database, payload: CycleCountPayload): Promise<string[]> {
  const codes = [...new Set(payload.productCodes ?? [])];
  ensureStatus(codes.length > 0, 'CYCLE_COUNT_SCOPE_INVALID', '指定商品范围必须选择商品', 422);
  const rows = await db.all(
    `SELECT p.code,p.inventory_eligible,p.source_del_flag,o.active AS owner_active
     FROM master_products p JOIN master_owners o ON o.code=p.owner_code
     WHERE p.code IN (${codes.map(() => '?').join(',')})`,
    codes,
  );
  ensureStatus(rows.length === codes.length, 'CYCLE_COUNT_SCOPE_INVALID', '部分商品不存在', 422);
  for (const row of rows)
    ensureStatus(
      Number(row.inventory_eligible) === 1 && Number(row.source_del_flag) === 0 && Number(row.owner_active) === 1,
      'CYCLE_COUNT_SCOPE_INVALID',
      `商品 ${row.code} 没有库存资格或所属货主已停用`,
      422,
    );
  return codes;
}

async function captureAggregate(db: Database, id: string, payload: CycleCountPayload, warehouse: string) {
  const table = await stockReadTable(db);
  if (payload.scopeKind === 'products') {
    const codes = await validateProducts(db, payload);
    for (const code of codes)
      await db.run(
        `INSERT INTO cycle_count_snapshots(cycle_count_id,owner_code,product_id,product_code,product_name,packages,weight_tonnes)
         SELECT ?,p.owner_code,p.id,p.code,p.name,COALESCE(s.packages,0),COALESCE(s.weight_tonnes,0)
         FROM master_products p LEFT JOIN ${table} s ON s.warehouse_code=? AND s.product_code=p.code
           AND s.owner_code=p.owner_code AND s.source_del_flag=0
         WHERE p.code=?`,
        [id, warehouse, code],
      );
    return;
  }
  const positive = `s.warehouse_code=? AND s.source_del_flag=0 AND p.source_del_flag=0
    AND (s.packages>0 OR s.weight_tonnes>0)`;
  if (payload.scopeKind === 'area') {
    await db.run(
      `INSERT INTO cycle_count_snapshots(cycle_count_id,owner_code,product_id,product_code,product_name,packages,weight_tonnes)
       SELECT ?,s.owner_code,p.id,p.code,p.name,s.packages,s.weight_tonnes
       FROM ${table} s JOIN master_products p ON p.code=s.product_code
       WHERE ${positive} AND s.rough_area=?`,
      [id, warehouse, payload.scopeArea],
    );
    return;
  }
  const total = Number(
    (
      await db.get(
        `SELECT COUNT(*) AS n FROM ${table} s JOIN master_products p ON p.code=s.product_code WHERE ${positive}`,
        [warehouse],
      )
    )?.n ?? 0,
  );
  ensureStatus(total > 0, 'CYCLE_COUNT_SCOPE_EMPTY', '该仓库按包、吨管理的库存没有可抽盘的余额。请核对仓库和盘点方式。', 422);
  const take = Math.max(1, Math.ceil((total * Number(payload.samplePercent)) / 100));
  ensureStatus(take <= CYCLE_COUNT_MAX_LINES, 'CYCLE_COUNT_SCOPE_INVALID', `抽盘行数超过上限 ${CYCLE_COUNT_MAX_LINES}`, 422);
  await db.run(
    `INSERT INTO cycle_count_snapshots(cycle_count_id,owner_code,product_id,product_code,product_name,packages,weight_tonnes)
     SELECT ?,s.owner_code,p.id,p.code,p.name,s.packages,s.weight_tonnes
     FROM ${table} s JOIN master_products p ON p.code=s.product_code
     WHERE ${positive}
     ORDER BY CRC32(CONCAT(?,s.owner_code,s.product_code)) LIMIT ?`,
    [id, warehouse, id, take],
  );
}

async function captureBuckets(db: Database, id: string, payload: CycleCountPayload, warehouse: string) {
  if (payload.scopeKind === 'products') {
    const codes = await validateProducts(db, payload);
    for (const code of codes)
      await db.run(
        `INSERT INTO cycle_count_bucket_snapshots(cycle_count_id,owner_code,product_id,product_code,product_name,
          batch_id,grade,piece_weight_grams,pieces)
         SELECT ?,b.owner_code,b.product_id,p.code,p.name,b.batch_id,b.grade,b.piece_weight_grams,b.pieces
         FROM stock_buckets b JOIN master_products p ON p.id=b.product_id
         WHERE b.warehouse_code=? AND b.is_shadow=0 AND b.pieces>0 AND p.code=?`,
        [id, warehouse, code],
      );
    return;
  }
  const positive = `b.warehouse_code=? AND b.is_shadow=0 AND b.pieces>0 AND p.source_del_flag=0`;
  if (payload.scopeKind === 'area') {
    await db.run(
      `INSERT INTO cycle_count_bucket_snapshots(cycle_count_id,owner_code,product_id,product_code,product_name,
        batch_id,grade,piece_weight_grams,pieces)
       SELECT ?,b.owner_code,b.product_id,p.code,p.name,b.batch_id,b.grade,b.piece_weight_grams,b.pieces
       FROM stock_buckets b JOIN master_products p ON p.id=b.product_id
       WHERE ${positive} AND b.rough_area=?`,
      [id, warehouse, payload.scopeArea],
    );
    return;
  }
  const total = Number(
    (
      await db.get(
        `SELECT COUNT(*) AS n FROM stock_buckets b JOIN master_products p ON p.id=b.product_id WHERE ${positive}`,
        [warehouse],
      )
    )?.n ?? 0,
  );
  ensureStatus(total > 0, 'CYCLE_COUNT_SCOPE_EMPTY', '该仓库没有件数大于零的件重库存。请核对仓库和盘点方式。', 422);
  const take = Math.max(1, Math.ceil((total * Number(payload.samplePercent)) / 100));
  ensureStatus(take <= CYCLE_COUNT_MAX_LINES, 'CYCLE_COUNT_SCOPE_INVALID', `抽盘行数超过上限 ${CYCLE_COUNT_MAX_LINES}`, 422);
  await db.run(
    `INSERT INTO cycle_count_bucket_snapshots(cycle_count_id,owner_code,product_id,product_code,product_name,
      batch_id,grade,piece_weight_grams,pieces)
     SELECT ?,b.owner_code,b.product_id,p.code,p.name,b.batch_id,b.grade,b.piece_weight_grams,b.pieces
     FROM stock_buckets b JOIN master_products p ON p.id=b.product_id
     WHERE ${positive}
     ORDER BY CRC32(CONCAT(?,b.owner_code,p.code,IFNULL(b.batch_id,''),IFNULL(b.grade,''),b.piece_weight_grams)) LIMIT ?`,
    [id, warehouse, id, take],
  );
}

async function finalizeSnapshots(db: Database, id: string, bucket: boolean, warehouse: string) {
  const rows = bucket
    ? await db.all(
        `SELECT owner_code,product_code,batch_id,grade,piece_weight_grams,pieces
         FROM cycle_count_bucket_snapshots WHERE cycle_count_id=?
         ORDER BY owner_code,product_code,batch_key,grade_key,piece_weight_grams`,
        [id],
      )
    : await db.all(
        `SELECT owner_code,product_code,packages,weight_tonnes FROM cycle_count_snapshots
         WHERE cycle_count_id=? ORDER BY owner_code,product_code`,
        [id],
      );
  ensureStatus(rows.length > 0, 'CYCLE_COUNT_SCOPE_EMPTY', '所选范围在该仓库没有可盘库存，请调整范围', 422);
  ensureStatus(
    rows.length <= CYCLE_COUNT_MAX_LINES,
    'CYCLE_COUNT_SCOPE_INVALID',
    `抽盘行数超过上限 ${CYCLE_COUNT_MAX_LINES}`,
    422,
  );
  await db.run('UPDATE cycle_counts SET snapshot_hash=?,line_count=? WHERE id=?', [
    hash(JSON.stringify(rows)),
    rows.length,
    id,
  ]);
  if (bucket) {
    await db.run(
      `INSERT INTO cycle_count_bucket_readings(cycle_count_id,owner_code,product_code,batch_id,grade,piece_weight_grams)
       SELECT cycle_count_id,owner_code,product_code,batch_id,grade,piece_weight_grams
       FROM cycle_count_bucket_snapshots WHERE cycle_count_id=?`,
      [id],
    );
    await db.run(
      `INSERT INTO cycle_count_cells(cycle_count_id,inventory_layer,warehouse_code,owner_code,product_id,product_code,
        batch_id,grade,piece_weight_grams)
       SELECT ?,'bucket',?,owner_code,product_id,product_code,batch_id,grade,piece_weight_grams
       FROM cycle_count_bucket_snapshots WHERE cycle_count_id=?`,
      [id, warehouse, id],
    );
  } else {
    await db.run(
      `INSERT INTO cycle_count_readings(cycle_count_id,owner_code,product_code)
       SELECT cycle_count_id,owner_code,product_code FROM cycle_count_snapshots WHERE cycle_count_id=?`,
      [id],
    );
    await db.run(
      `INSERT INTO cycle_count_cells(cycle_count_id,inventory_layer,warehouse_code,owner_code,product_id,product_code,
        piece_weight_grams)
       SELECT ?,'aggregate',?,owner_code,product_id,product_code,0
       FROM cycle_count_snapshots WHERE cycle_count_id=?`,
      [id, warehouse, id],
    );
  }
}

export async function createCycleCount(db: Database, input: unknown, key: string, actor: Actor) {
  const payload = createCycleCountSchema.parse(input);
  const businessDate = payload.businessDate ?? shanghaiToday();
  ensureStatus(businessDate <= shanghaiToday(), 'CYCLE_COUNT_SCOPE_INVALID', '盘点日期不能晚于今天', 422);
  ensureStatus(payload.scopeKind !== 'area' || payload.scopeArea !== null, 'CYCLE_COUNT_SCOPE_INVALID', '按区域抽盘必须选择区域', 422);
  ensureStatus(payload.scopeKind === 'area' || payload.scopeArea === null, 'CYCLE_COUNT_SCOPE_INVALID', '只有按区域抽盘才能填区域', 422);
  ensureStatus(
    payload.scopeKind !== 'sample' || (payload.samplePercent !== null && payload.samplePercent >= 1),
    'CYCLE_COUNT_SCOPE_INVALID',
    '随机抽盘必须填写 1–100 的比例',
    422,
  );
  ensureStatus(payload.scopeKind === 'sample' || payload.samplePercent === null, 'CYCLE_COUNT_SCOPE_INVALID', '只有随机抽盘才能填比例', 422);
  const bucket = payload.inventoryLayer === 'bucket';
  return db.transaction(async (tx) => {
    if (!(await p3_0eReady(tx))) throw notMigrated();
    await lockInventoryWriter(tx);
    const intent = { ...payload, businessDate };
    const replay = await replayCommand(tx, 'cycle_count.create', key, intent, actor, cycleCountRowSchema);
    if (replay) return replay;
    await activeMaster(tx, 'warehouses', payload.warehouseCode);
    await assertNoWarehouseStocktake(tx, payload.warehouseCode);
    await assertNoActiveCycleCount(tx, payload.warehouseCode);
    const id = randomUUID();
    const now = String((await tx.get('SELECT UTC_TIMESTAMP(3) AS time'))?.time);
    const number = `XPD-${now.slice(0, 10).replaceAll('-', '')}-${id.replaceAll('-', '').slice(0, 10).toUpperCase()}`;
    const watermark = Number(
      (
        await tx.get(
          'SELECT COALESCE(MAX(id),0) AS n FROM stock_journal WHERE warehouse_code=? AND source_del_flag=0',
          [payload.warehouseCode],
        )
      )?.n ?? 0,
    );
    await tx.run(
      `INSERT INTO cycle_counts(id,number,warehouse_code,inventory_layer,cycle_type,scope_kind,scope_area,
        sample_percent,business_date,status,snapshot_at,journal_watermark,snapshot_hash,revision,line_count,
        created_by,created_at)
       VALUES(?,?,?,?,?,?,?,?,?,'counting',?,?, '',0,0,?,?)`,
      [
        id,
        number,
        payload.warehouseCode,
        bucket ? 'bucket' : 'aggregate',
        payload.cycleType,
        payload.scopeKind,
        payload.scopeArea,
        payload.samplePercent,
        businessDate,
        now,
        watermark,
        actor.username,
        now,
      ],
    );
    if (bucket) await captureBuckets(tx, id, payload, payload.warehouseCode);
    else await captureAggregate(tx, id, payload, payload.warehouseCode);
    await finalizeSnapshots(tx, id, bucket, payload.warehouseCode);
    const after = await getCycleCount(tx, id);
    await audit(tx, actor, {
      action: 'cycle_count.create',
      targetId: id,
      before: null,
      after: {
        number,
        businessDate,
        cycleType: payload.cycleType,
        inventoryLayer: bucket ? '按件重盘点' : '按包数和吨数盘点',
        scopeKind: payload.scopeKind,
        scopeArea: payload.scopeArea,
        samplePercent: payload.samplePercent,
        lineCount: after.lineCount,
        lockedCellCount: after.lockedCellCount,
      },
    });
    await saveCommand(tx, 'cycle_count.create', key, intent, actor, after);
    return after;
  });
}
