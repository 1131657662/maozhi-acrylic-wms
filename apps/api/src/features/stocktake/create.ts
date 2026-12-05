import { randomUUID } from 'node:crypto';
import { createStocktakeSchema, stocktakeSchema, type CreateStocktake } from '@wms/contracts';
import type { Database } from '../../db/mysql.ts';
import { stockReadTable, stocktakeLayersReady } from '../../db/schema-support.ts';
import { audit, type Actor } from '../../shared/audit.ts';
import { AppError, ensure } from '../../shared/errors.ts';
import { hash } from '../../shared/hash.ts';
import { replayCommand, saveCommand } from '../../shared/idempotency.ts';
import { lockInventoryWriter } from '../inventory/operation.ts';
import { activeMaster } from '../master-data/catalogs.ts';
import { assertStocktakeOwnerUnique, resolvedOwnerSql } from './owner-guard.ts';
import { assertWarehouseOpen, journalWatermark } from './window.ts';
import { getStocktake } from './read-model.ts';
import { isBlindHidden, publicHeader } from './visibility.ts';
import { assertStocktakeCreateAllowed } from '../stock/bucket-switch/guard.ts';
import { assertNoActiveCycleCount } from '../cycle-count/guard.ts';

async function validateProductScope(db: Database, payload: CreateStocktake) {
  const codes = payload.productCodes;
  if (!codes) return;
  const valid = await db.get(
    `SELECT COUNT(*) AS n FROM master_products WHERE inventory_eligible=1
    AND active=1 AND source_del_flag=0 AND code IN (${codes.map(() => '?').join(',')})`,
    codes,
  );
  ensure(Number(valid?.n) === codes.length, 'PRODUCT_NOT_INVENTORY', '盘点范围只能包含有库存资格的商品');
}

async function captureAggregate(db: Database, id: string, input: CreateStocktake) {
  const codes = input.productCodes;
  if (codes) await validateProductScope(db, input);
  const table = await stockReadTable(db);
  const filter = codes
    ? `p.active=1 AND p.code IN (${codes.map(() => '?').join(',')})`
    : 's.product_code IS NOT NULL AND (p.active=1 OR s.packages<>0 OR s.weight_tonnes<>0)';
  // G1: each product cell is resolved to exactly one owner so the snapshot never fans out per owner.
  await db.run(
    `INSERT INTO stocktake_snapshots(stocktake_id,product_code,product_name,packages,weight_tonnes)
    SELECT ?,p.code,p.name,COALESCE(s.packages,0),COALESCE(s.weight_tonnes,0)
    FROM master_products p LEFT JOIN ${table} s ON s.product_code=p.code AND s.warehouse_code=? AND s.source_del_flag=0
      AND s.owner_code=${resolvedOwnerSql('?', 'p.code', table)}
    WHERE p.inventory_eligible=1 AND p.source_del_flag=0 AND ${filter}`,
    [id, input.warehouseCode, input.warehouseCode, ...(codes ?? [])],
  );
  const rows = await db.all(
    'SELECT product_code,packages,weight_tonnes FROM stocktake_snapshots WHERE stocktake_id=? ORDER BY product_code',
    [id],
  );
  ensure(rows.length > 0, 'EMPTY_STOCKTAKE', '所选仓库暂无 商品库存；可指定商品生成零库存快照');
  await db.run('UPDATE stocktakes SET snapshot_hash=?,line_count=? WHERE id=?', [
    hash(JSON.stringify(rows)),
    rows.length,
    id,
  ]);
  await db.run(
    'INSERT INTO stocktake_readings(stocktake_id,product_code) SELECT stocktake_id,product_code FROM stocktake_snapshots WHERE stocktake_id=?',
    [id],
  );
}

/** 桶层快照：只收该仓实桶且 pieces>0 的完整桶键；无桶不能生成零快照。 */
async function captureBuckets(db: Database, id: string, input: CreateStocktake) {
  const codes = input.productCodes;
  if (codes) await validateProductScope(db, input);
  const filter = codes ? `AND p.active=1 AND p.code IN (${codes.map(() => '?').join(',')})` : '';
  await db.run(
    `INSERT INTO stocktake_bucket_snapshots(stocktake_id,owner_code,product_id,product_code,product_name,
      batch_id,grade,piece_weight_grams,pieces)
    SELECT ?,b.owner_code,b.product_id,p.code,p.name,b.batch_id,b.grade,b.piece_weight_grams,b.pieces
    FROM stock_buckets b JOIN master_products p ON p.id=b.product_id
    WHERE b.warehouse_code=? AND b.is_shadow=0 AND b.pieces>0
      AND p.inventory_eligible=1 AND p.source_del_flag=0 ${filter}`,
    [id, input.warehouseCode, ...(codes ?? [])],
  );
  const rows = await db.all(
    `SELECT owner_code,product_id,product_code,batch_id,grade,piece_weight_grams,pieces
    FROM stocktake_bucket_snapshots WHERE stocktake_id=?
    ORDER BY owner_code,product_code,batch_key,grade_key,piece_weight_grams`,
    [id],
  );
  if (!rows.length)
    throw new AppError('EMPTY_BUCKET_STOCKTAKE', '所选范围暂无件重桶库存；桶层盘点只盘已有实桶', 422);
  await db.run('UPDATE stocktakes SET snapshot_hash=?,line_count=? WHERE id=?', [
    hash(JSON.stringify(rows)),
    rows.length,
    id,
  ]);
  await db.run(
    `INSERT INTO stocktake_bucket_readings(stocktake_id,owner_code,product_id,batch_id,grade,piece_weight_grams)
    SELECT stocktake_id,owner_code,product_id,batch_id,grade,piece_weight_grams
    FROM stocktake_bucket_snapshots WHERE stocktake_id=?`,
    [id],
  );
}

async function insertHeader(db: Database, input: CreateStocktake, actor: Actor) {
  const id = randomUUID();
  const time = String((await db.get('SELECT UTC_TIMESTAMP(3) AS time'))?.time);
  const number = `PD-${time.slice(0, 10).replaceAll('-', '')}-${id.slice(0, 13).replaceAll('-', '').toUpperCase()}`;
  const layered = await stocktakeLayersReady(db);
  const layerColumns = layered ? ',inventory_layer' : '';
  const layerValues = layered ? ',?' : '';
  const values: (string | number | null)[] = [
    id,
    number,
    input.warehouseCode,
    input.productCodes ? 'products' : 'warehouse',
    'counting',
    time,
    await journalWatermark(db, input.warehouseCode),
    '',
    actor.username,
    input.mode ?? 'open',
  ];
  if (layered) values.push(input.inventoryLayer ?? 'aggregate');
  await db.run(
    `INSERT INTO stocktakes(id,number,warehouse_code,scope_kind,status,snapshot_at,journal_watermark,
    snapshot_hash,line_count,created_by,mode${layerColumns}) VALUES(?,?,?,?,?,?,?,?,0,?,?${layerValues})`,
    values,
  );
  await db.run('INSERT INTO stocktake_windows(stocktake_id,warehouse_code,started_at) VALUES(?,?,?)', [
    id,
    input.warehouseCode,
    time,
  ]);
  return id;
}

export async function createStocktake(db: Database, input: CreateStocktake, key: string, actor: Actor) {
  const payload = createStocktakeSchema.parse(input);
  if (payload.inventoryLayer === 'bucket' && payload.mode === 'blind')
    throw new AppError('STOCKTAKE_BUCKET_BLIND_UNSUPPORTED', '件重桶层盘点暂不支持盲盘', 422);
  // Preserve the pre-024 (and pre-047) idempotency fingerprint for default aggregate creates.
  const { mode, inventoryLayer, ...legacyPayload } = payload;
  const intent =
    inventoryLayer === 'aggregate' ? (mode === 'open' ? legacyPayload : { mode, ...legacyPayload }) : payload;
  return db.transaction(async (tx) => {
    await lockInventoryWriter(tx);
    const replay = await replayCommand(tx, 'stocktake.create', key, intent, actor, stocktakeSchema);
    if (replay) return replay;
    await activeMaster(tx, 'warehouses', payload.warehouseCode);
    await assertWarehouseOpen(tx, payload.warehouseCode);
    await assertNoActiveCycleCount(tx, payload.warehouseCode);
    await assertStocktakeCreateAllowed(tx, payload.warehouseCode, payload.inventoryLayer ?? 'aggregate');
    if (payload.inventoryLayer === 'bucket' && !(await stocktakeLayersReady(tx)))
      throw new AppError('SCHEMA_NOT_MIGRATED', '数据库未应用桶级盘点迁移（047），桶层盘点暂不可用', 409);
    // G1 must run before the aggregate snapshot is frozen: an ambiguous cell cannot be counted by one owner.
    // 桶层每行已带明确货主，不需要也不应做「一商品一货主」推断。
    if (payload.inventoryLayer === 'aggregate')
      await assertStocktakeOwnerUnique(tx, payload.warehouseCode, payload.productCodes);
    const id = await insertHeader(tx, payload, actor);
    if (payload.inventoryLayer === 'bucket') await captureBuckets(tx, id, payload);
    else await captureAggregate(tx, id, payload);
    const after = await getStocktake(tx, id);
    await audit(tx, actor, {
      action: 'stocktake.create',
      targetId: id,
      before: null,
      after: isBlindHidden(after) ? publicHeader(after) : after,
    });
    await saveCommand(tx, 'stocktake.create', key, intent, actor, after);
    return after;
  });
}
