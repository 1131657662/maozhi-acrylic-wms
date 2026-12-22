import { stocktakePreviewSchema, stocktakeCopy, discoveryCopy, type Stocktake } from '@wms/contracts';
import type { Database } from '../../db/mysql.ts';
import { hash } from '../../shared/hash.ts';
import { getStocktake } from './read-model.ts';
import { unpostedDocuments } from './unposted.ts';
import { journalWatermark } from './window.ts';
import { isBlindHidden } from './visibility.ts';
import { AppError, ensure } from '../../shared/errors.ts';
import { discoveryState } from './discovery-validation.ts';
import { assertStocktakeOwnerUnique } from './owner-guard.ts';
import { assertSnapshotOwnersPostable, STOCKTAKE_OWNER_SCHEMA_MESSAGE } from './snapshot-owner.ts';
import { stockReadTable, stocktakeSnapshotOwnerReady } from '../../db/schema-support.ts';

export async function balanceMismatches(db: Database, id: string, warehouse: string): Promise<number> {
  // R1-F01：漂移比较只对快照冻结货主自己的聚合库存行；历史 NULL 行由 assertSnapshotOwnersPostable 报未知，不当作 drift。
  const row = await db.get(
    `SELECT COUNT(*) AS n FROM stocktake_snapshots s
    LEFT JOIN stock_aggregate b ON b.warehouse_code=? AND b.product_code=s.product_code AND b.source_del_flag=0
      AND b.owner_code=s.owner_code
    WHERE s.stocktake_id=? AND s.owner_code IS NOT NULL
      AND (s.packages<>COALESCE(b.packages,0) OR s.weight_tonnes<>COALESCE(b.weight_tonnes,0))`,
    [warehouse, id],
  );
  return Number(row?.n ?? 0);
}

/** 桶层漂移：快照桶缺失/件数变化。影子桶不参与。 */
async function bucketMismatches(db: Database, id: string, warehouse: string): Promise<number> {
  const row = await db.get(
    `SELECT COUNT(*) AS n FROM stocktake_bucket_snapshots s
    LEFT JOIN stock_buckets b ON b.warehouse_code=? AND b.owner_code=s.owner_code AND b.product_id=s.product_id
      AND b.batch_key=s.batch_key AND b.grade_key=s.grade_key AND b.piece_weight_grams=s.piece_weight_grams
      AND b.is_shadow=0
    WHERE s.stocktake_id=? AND (b.pieces IS NULL OR b.pieces<>s.pieces)`,
    [warehouse, id],
  );
  return Number(row?.n ?? 0);
}

/** 快照外仍有正件数实桶：全仓范围看整仓，指定商品范围只看已入快照的商品。 */
async function bucketExtras(db: Database, take: Stocktake): Promise<number> {
  const scope =
    take.scope === 'warehouse'
      ? ''
      : 'AND b.product_id IN (SELECT DISTINCT product_id FROM stocktake_bucket_snapshots WHERE stocktake_id=?)';
  const values: (string | number)[] = [take.warehouseCode, take.id];
  if (take.scope !== 'warehouse') values.push(take.id);
  const row = await db.get(
    `SELECT COUNT(*) AS n FROM stock_buckets b
    WHERE b.warehouse_code=? AND b.is_shadow=0 AND b.pieces>0
      AND NOT EXISTS(SELECT 1 FROM stocktake_bucket_snapshots s
        WHERE s.stocktake_id=? AND s.owner_code=b.owner_code AND s.product_id=b.product_id
          AND s.batch_key=b.batch_key AND s.grade_key=b.grade_key
          AND s.piece_weight_grams=b.piece_weight_grams)
      ${scope}`,
    values,
  );
  return Number(row?.n ?? 0);
}

/** G1 scope: only the counted products (fixed snapshot + discovered lines) must resolve to one owner. */
async function countedProducts(db: Database, id: string): Promise<string[]> {
  const rows = await db.all(
    `SELECT product_code FROM stocktake_snapshots WHERE stocktake_id=?
    UNION SELECT product_code FROM stocktake_discovery_lines WHERE stocktake_id=?`,
    [id, id],
  );
  return rows.map((row) => String(row.product_code));
}

function blockersFor(take: Stocktake, drift: boolean) {
  const blockers: { code: string; message: string }[] = [];
  if (take.status !== 'counting') blockers.push({ code: 'STOCKTAKE_CLOSED', message: '盘点已完成或已作废，不能将盘点结果记入库存' });
  if (take.recordedCount !== take.lineCount)
    blockers.push({
      code: 'STOCKTAKE_INCOMPLETE',
      message: `还有 ${take.lineCount - take.recordedCount} 行未录入；未录不等于零`,
    });
  if (drift)
    blockers.push({
      code: 'STOCKTAKE_STOCK_DRIFT',
      message: '盘点期间库存或流水发生变化，暂不能按实盘结果更新库存。请保留实盘记录，联系管理员核对库存流水。',
    });
  return blockers;
}

async function bucketPreview(db: Database, take: Stocktake) {
  const unposted = await unpostedDocuments(db, take);
  const watermark = await journalWatermark(db, take.warehouseCode);
  const original = await db.get('SELECT journal_watermark FROM stocktakes WHERE id=?', [take.id]);
  const readings = await db.all(
    `SELECT owner_code,product_id,batch_id,grade,piece_weight_grams,revision
    FROM stocktake_bucket_readings WHERE stocktake_id=?
    ORDER BY owner_code,product_id,batch_key,grade_key,piece_weight_grams`,
    [take.id],
  );
  const mismatch = await bucketMismatches(db, take.id, take.warehouseCode);
  const extra = await bucketExtras(db, take);
  const drift = watermark !== Number(original?.journal_watermark) || mismatch > 0 || extra > 0;
  const result = { stocktake: take, unposted, blockers: blockersFor(take, drift) };
  return stocktakePreviewSchema.parse({
    ...result,
    token: hash(
      JSON.stringify({
        ...result,
        inventoryLayer: 'bucket',
        watermark,
        mismatch,
        extra,
        readings,
      }),
    ),
  });
}

export async function stocktakePreview(db: Database, id: string) {
  const table = await stockReadTable(db);
  const take = await getStocktake(db, id);
  ensure(!isBlindHidden(take), 'STOCKTAKE_NOT_REVEALED', stocktakeCopy.revealFirst);
  if (take.inventoryLayer === 'bucket') return bucketPreview(db, take);
  // R1-F01：未应用 066 的旧库聚合盘点 fail closed（不再走默认货主回退的旧解析）。
  if (!(await stocktakeSnapshotOwnerReady(db)))
    throw new AppError('SCHEMA_NOT_MIGRATED', STOCKTAKE_OWNER_SCHEMA_MESSAGE, 409);
  // G1 blocks continuing/writing an ambiguous count, but a completed/voided count stays viewable.
  if (take.status === 'counting') {
    await assertStocktakeOwnerUnique(db, take.warehouseCode, await countedProducts(db, id));
    // 历史快照未冻结货主（NULL）或冻结货主与当前库存/商品主档冲突 → 422 阻断；不读取默认货主猜测。
    await assertSnapshotOwnersPostable(db, id, take.warehouseCode);
  }
  const unposted = await unpostedDocuments(db, take);
  const watermark = await journalWatermark(db, take.warehouseCode);
  const original = await db.get('SELECT journal_watermark FROM stocktakes WHERE id=?', [id]);
  const discoveries = await discoveryState(db, id, take.warehouseCode);
  const readings = await db.all(
    'SELECT product_code,revision FROM stocktake_readings WHERE stocktake_id=? ORDER BY product_code',
    [id],
  );
  const mismatch = await balanceMismatches(db, id, take.warehouseCode);
  const extra =
    take.scope === 'warehouse'
      ? Number(
          (
            await db.get(
              `SELECT COUNT(DISTINCT b.product_code) AS n FROM ${table} b
    JOIN master_products p ON p.code=b.product_code AND p.inventory_eligible=1 AND p.source_del_flag=0
    WHERE b.warehouse_code=? AND b.source_del_flag=0 AND (b.packages<>0 OR b.weight_tonnes<>0)
    AND NOT EXISTS(SELECT 1 FROM stocktake_snapshots s
      WHERE s.stocktake_id=? AND s.product_code=b.product_code)
    AND NOT EXISTS(SELECT 1 FROM stocktake_discovery_lines d WHERE d.stocktake_id=? AND d.product_code=b.product_code)`,
              [take.warehouseCode, id, id],
            )
          )?.n,
        )
      : 0;
  const blockers = blockersFor(take, watermark !== Number(original?.journal_watermark) || mismatch > 0 || extra > 0);
  if (discoveries.overlap) blockers.push({ code: 'DISCOVERY_OVERLAP', message: discoveryCopy.overlap });
  if (discoveries.invalid) blockers.push({ code: 'DISCOVERY_POSTING_INVALID', message: discoveryCopy.invalidPosting });
  const result = { stocktake: take, unposted, blockers };
  return stocktakePreviewSchema.parse({
    ...result,
    token: hash(
      JSON.stringify({
        ...result,
        inventoryLayer: 'aggregate',
        watermark,
        mismatch,
        extra,
        discoveries,
        readings,
      }),
    ),
  });
}
