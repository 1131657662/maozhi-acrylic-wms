import { stocktakePreviewSchema, stocktakeCopy, discoveryCopy, type Stocktake } from '@wms/contracts';
import type { Database } from '../../db/mysql.ts';
import { hash } from '../../shared/hash.ts';
import { getStocktake } from './read-model.ts';
import { unpostedDocuments } from './unposted.ts';
import { journalWatermark } from './window.ts';
import { isBlindHidden } from './visibility.ts';
import { ensure } from '../../shared/errors.ts';
import { discoveryState } from './discovery-validation.ts';
import { assertStocktakeOwnerUnique, resolvedOwnerSql } from './owner-guard.ts';
import { stockReadTable } from '../../db/schema-support.ts';

export async function balanceMismatches(db: Database, id: string, warehouse: string): Promise<number> {
  const table = await stockReadTable(db);
  const row = await db.get(
    `SELECT COUNT(*) AS n FROM stocktake_snapshots s
    LEFT JOIN ${table} b ON b.warehouse_code=? AND b.product_code=s.product_code AND b.source_del_flag=0
      AND b.owner_code=${resolvedOwnerSql('?', 's.product_code', table)}
    WHERE s.stocktake_id=? AND (s.packages<>COALESCE(b.packages,0) OR s.weight_tonnes<>COALESCE(b.weight_tonnes,0))`,
    [warehouse, warehouse, id],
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
  if (take.status !== 'counting') blockers.push({ code: 'STOCKTAKE_CLOSED', message: '盘点已终结，不能再次回写' });
  if (take.recordedCount !== take.lineCount)
    blockers.push({
      code: 'STOCKTAKE_INCOMPLETE',
      message: `还有 ${take.lineCount - take.recordedCount} 行未录入；未录不等于零`,
    });
  if (drift)
    blockers.push({
      code: 'STOCKTAKE_STOCK_DRIFT',
      message: '暂停期间库存或流水被外部修改，禁止覆盖；请保全记录并核对',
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
  // G1 blocks continuing/writing an ambiguous count, but a completed/voided count stays viewable.
  if (take.status === 'counting') await assertStocktakeOwnerUnique(db, take.warehouseCode, await countedProducts(db, id));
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
