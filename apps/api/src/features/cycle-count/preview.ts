import { cycleCountPreviewSchema, type CycleCountPreview } from '@wms/contracts';
import type { Database } from '../../db/mysql.ts';
import { hash } from '../../shared/hash.ts';
import { getCycleCount } from './read-model.ts';

async function aggregateMismatch(db: Database, id: string, warehouse: string): Promise<number> {
  const row = await db.get(
    `SELECT COUNT(*) AS n FROM cycle_count_snapshots s
     LEFT JOIN stock b ON b.warehouse_code=? AND b.owner_code=s.owner_code AND b.product_code=s.product_code
       AND b.source_del_flag=0
     WHERE s.cycle_count_id=? AND (s.packages<>COALESCE(b.packages,0) OR s.weight_tonnes<>COALESCE(b.weight_tonnes,0))`,
    [warehouse, id],
  );
  return Number(row?.n ?? 0);
}
async function bucketMismatch(db: Database, id: string, warehouse: string): Promise<number> {
  const row = await db.get(
    `SELECT COUNT(*) AS n FROM cycle_count_bucket_snapshots s
     LEFT JOIN stock_buckets b ON b.warehouse_code=? AND b.owner_code=s.owner_code AND b.product_id=s.product_id
       AND b.batch_key=s.batch_key AND b.grade_key=s.grade_key AND b.piece_weight_grams=s.piece_weight_grams
       AND b.is_shadow=0
     WHERE s.cycle_count_id=? AND (b.pieces IS NULL OR b.pieces<>s.pieces)`,
    [warehouse, id],
  );
  return Number(row?.n ?? 0);
}
async function readingVersions(db: Database, id: string, bucket: boolean) {
  return bucket
    ? db.all(
        `SELECT owner_code,product_code,batch_key,grade_key,piece_weight_grams,revision
         FROM cycle_count_bucket_readings WHERE cycle_count_id=?
         ORDER BY owner_code,product_code,batch_key,grade_key,piece_weight_grams`,
        [id],
      )
    : db.all(
        'SELECT owner_code,product_code,revision FROM cycle_count_readings WHERE cycle_count_id=? ORDER BY owner_code,product_code',
        [id],
      );
}

/**
 * 循环盘点差异预览（只读）：返回逐行差异由 read-model 提供，这里只产出阻断项与版本令牌。
 * 令牌绑定：头 revision + 快照 hash + 水位 + 全部读数版本 + 漂移行数；
 * 任一读数/头/库存变化都会使旧令牌失效。
 */
export async function cycleCountPreview(db: Database, id: string): Promise<CycleCountPreview> {
  const head = await getCycleCount(db, id);
  const bucket = head.inventoryLayer === 'bucket';
  const watermark = Number(
    (
      await db.get('SELECT COALESCE(MAX(id),0) AS n FROM stock_journal WHERE warehouse_code=? AND source_del_flag=0', [
        head.warehouseCode,
      ])
    )?.n ?? 0,
  );
  const mismatch = bucket
    ? await bucketMismatch(db, id, head.warehouseCode)
    : await aggregateMismatch(db, id, head.warehouseCode);
  const readings = await readingVersions(db, id, bucket);
  const blockers: { code: string; message: string }[] = [];
  if (head.status !== 'counting') blockers.push({ code: 'CYCLE_COUNT_CLOSED', message: '循环盘点已终结，不能再次回写' });
  if (head.recordedCount !== head.lineCount)
    blockers.push({
      code: 'CYCLE_COUNT_INCOMPLETE',
      message: `还有 ${head.lineCount - head.recordedCount} 行未录入；未录不等于零`,
    });
  if (head.lockedCellCount !== head.lineCount)
    blockers.push({ code: 'CYCLE_COUNT_CELL_LOCK_LOST', message: '库存格暂停归属异常，请保留现场并联系维护' });
  if (mismatch > 0)
    blockers.push({
      code: 'CYCLE_COUNT_STALE',
      message: bucket
        ? '抽盘期间桶件数或桶键被外部修改，禁止覆盖；请作废重建'
        : '抽盘期间库存或流水被外部修改，禁止覆盖；请保全记录并核对',
    });
  return cycleCountPreviewSchema.parse({
    cycleCount: head,
    blockers,
    token: hash(
      JSON.stringify({
        id,
        revision: head.revision,
        snapshotHash: head.snapshotHash,
        inventoryLayer: head.inventoryLayer,
        watermark,
        mismatch,
        readings,
      }),
    ),
  });
}
