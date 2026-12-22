import {
  roughLocationOptionsSchema,
  roughLocationResultSchema,
  ROUGH_LOCATION_MAX,
  inventoryLayerLabel,
  updateRoughLocationSchema,
  type UpdateRoughLocation,
} from '@wms/contracts';
import type { Database, Row } from '../../../db/mysql.ts';
import { isoDate } from '../../../db/dates.ts';
import { p3_0eReady, stockReadTable } from '../../../db/schema-support.ts';
import { AppError, ensureStatus } from '../../../shared/errors.ts';
import { audit, type Actor } from '../../../shared/audit.ts';

const notMigrated = () =>
  new AppError('SCHEMA_NOT_MIGRATED', '当前系统版本暂不支持更新区域和包装信息，请联系系统维护人员。', 409);

/** 归一：未提交(undefined)=保持不变；null/空串=清空；其余去首尾空白并校验长度/控制字符。 */
function normalize(value: string | null | undefined, label: string): string | null | undefined {
  if (value === undefined) return undefined;
  if (value === null) return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  ensureStatus(trimmed.length <= ROUGH_LOCATION_MAX, 'ROUGH_LOCATION_INVALID', `${label}不能超过 ${ROUGH_LOCATION_MAX} 个字符`, 422);
  ensureStatus(!/[\u0000-\u001f\u007f]/.test(trimmed), 'ROUGH_LOCATION_INVALID', `${label}不能包含控制字符`, 422);
  return trimmed;
}

async function options(db: Database, warehouse: string) {
  const table = await stockReadTable(db);
  const areas = await db.all(
    `SELECT DISTINCT rough_area AS value FROM ${table}
      WHERE warehouse_code=? AND source_del_flag=0 AND rough_area IS NOT NULL
     UNION SELECT DISTINCT rough_area AS value FROM stock_buckets
      WHERE warehouse_code=? AND is_shadow=0 AND rough_area IS NOT NULL
     ORDER BY value LIMIT 200`,
    [warehouse, warehouse],
  );
  const traits = await db.all(
    `SELECT DISTINCT packaging_trait AS value FROM ${table}
      WHERE warehouse_code=? AND source_del_flag=0 AND packaging_trait IS NOT NULL
     UNION SELECT DISTINCT packaging_trait AS value FROM stock_buckets
      WHERE warehouse_code=? AND is_shadow=0 AND packaging_trait IS NOT NULL
     ORDER BY value LIMIT 200`,
    [warehouse, warehouse],
  );
  return roughLocationOptionsSchema.parse({
    areas: areas.map((row) => String(row.value)),
    traits: traits.map((row) => String(row.value)),
  });
}

function result(row: Row, layer: 'aggregate' | 'bucket') {
  return roughLocationResultSchema.parse({
    layer,
    warehouseCode: String(row.warehouse_code),
    ownerCode: String(row.owner_code),
    productCode: String(row.product_code),
    batchId: row.batch_id == null ? null : String(row.batch_id),
    grade: row.grade == null ? null : String(row.grade),
    pieceWeightGrams: layer === 'bucket' ? Number(row.piece_weight_grams) : null,
    roughArea: row.rough_area == null ? null : String(row.rough_area),
    packagingTrait: row.packaging_trait == null ? null : String(row.packaging_trait),
    updatedAt: row.rough_location_updated_at == null ? null : isoDate(row.rough_location_updated_at),
  });
}

/** F3：审计 before/after 与 §5.3 对齐——层、完整桶键摘要、区域/包装特征、更新时间。 */
function auditValues(
  row: Row,
  layer: 'aggregate' | 'bucket',
  batchNo: string | null,
): Record<string, unknown> {
  return {
    layer: inventoryLayerLabel(layer),
    batchNo,
    grade: row.grade == null ? null : String(row.grade),
    pieceWeightGrams: layer === 'bucket' ? Number(row.piece_weight_grams) : null,
    roughArea: row.rough_area == null ? null : String(row.rough_area),
    packagingTrait: row.packaging_trait == null ? null : String(row.packaging_trait),
    updatedAt: row.rough_location_updated_at == null ? null : isoDate(row.rough_location_updated_at),
  };
}

function targetId(
  payload: UpdateRoughLocation,
  bucket: { batchId: string | null; grade: string | null; pieceWeightGrams: number } | undefined,
  batchNo: string | null,
): string {
  const summary = bucket
    ? `#b=${batchNo ?? '-'};g=${bucket.grade ?? '-'};w=${bucket.pieceWeightGrams}g`
    : '';
  const base = `${payload.warehouseCode}/${payload.ownerCode}/${payload.productCode}`;
  if (base.length + summary.length <= 100) return `${base}${summary}`;
  // 超长编码时优先保留完整桶键摘要，只压缩前面的仓/货主/商品基串（现网编码短，正常不会触发）。
  return `${base.slice(0, Math.max(0, 100 - summary.length))}${summary}`;
}

export async function updateRoughLocation(db: Database, input: unknown, actor: Actor) {
  const payload = updateRoughLocationSchema.parse(input) as UpdateRoughLocation;
  ensureStatus(
    payload.layer !== 'bucket' || payload.bucket !== undefined,
    'ROUGH_LOCATION_INVALID',
    '请选中对应的货物，核对批号、等级和单件重量。',
    422,
  );
  const roughArea = normalize(payload.roughArea, '区域');
  const packagingTrait = normalize(payload.packagingTrait, '包装特征');
  ensureStatus(roughArea !== undefined || packagingTrait !== undefined, 'ROUGH_LOCATION_INVALID', '没有需要更新的内容', 422);
  return db.transaction(async (tx) => {
    if (!(await p3_0eReady(tx))) throw notMigrated();
    const sets: string[] = [];
    const setValues: (string | number | null)[] = [];
    if (roughArea !== undefined) {
      sets.push('rough_area=?');
      setValues.push(roughArea);
    }
    if (packagingTrait !== undefined) {
      sets.push('packaging_trait=?');
      setValues.push(packagingTrait);
    }
    sets.push('rough_location_updated_at=UTC_TIMESTAMP(3)');
    if (payload.layer === 'aggregate') {
      const before = await tx.get(
        `SELECT * FROM stock_aggregate WHERE warehouse_code=? AND owner_code=? AND product_code=? AND source_del_flag=0 FOR UPDATE`,
        [payload.warehouseCode, payload.ownerCode, payload.productCode],
      );
      if (!before) throw new AppError('STOCK_CELL_NOT_FOUND', '库存行不存在，不能更新粗位置', 404);
      await tx.run(
        `UPDATE stock_aggregate SET ${sets.join(',')}
         WHERE warehouse_code=? AND owner_code=? AND product_code=? AND source_del_flag=0`,
        [...setValues, payload.warehouseCode, payload.ownerCode, payload.productCode],
      );
      const row = await tx.get(
        `SELECT * FROM stock_aggregate WHERE warehouse_code=? AND owner_code=? AND product_code=? AND source_del_flag=0`,
        [payload.warehouseCode, payload.ownerCode, payload.productCode],
      );
      const target = targetId(payload, undefined, null);
      await audit(tx, actor, {
        action: 'stock.rough_location.update',
        targetId: target,
        before: auditValues(before, 'aggregate', null),
        after: auditValues(row!, 'aggregate', null),
      });
      return result(row!, 'aggregate');
    }
    const bucket = payload.bucket!;
    const before = await tx.get(
      `SELECT * FROM stock_buckets
       WHERE warehouse_code=? AND owner_code=? AND product_id=(SELECT id FROM master_products WHERE code=?)
         AND batch_key=IFNULL(?,'') AND grade_key=IFNULL(?,'') AND piece_weight_grams=? AND is_shadow=0 FOR UPDATE`,
      [payload.warehouseCode, payload.ownerCode, payload.productCode, bucket.batchId, bucket.grade, bucket.pieceWeightGrams],
    );
    if (!before)
      throw new AppError(
        'BUCKET_NOT_FOUND',
        '找不到可更新的货物。请刷新库存明细，核对货主、商品、批号、等级和单件重量。',
        422,
      );
    const batchNo = bucket.batchId
      ? String((await tx.get('SELECT batch_no FROM product_batches WHERE id=?', [bucket.batchId]))?.batch_no ?? '')
      : null;
    await tx.run(
      `UPDATE stock_buckets SET ${sets.join(',')}
       WHERE warehouse_code=? AND owner_code=? AND product_id=?
         AND batch_key=IFNULL(?,'') AND grade_key=IFNULL(?,'') AND piece_weight_grams=? AND is_shadow=0`,
      [
        ...setValues,
        payload.warehouseCode,
        payload.ownerCode,
        String(before.product_id),
        bucket.batchId,
        bucket.grade,
        bucket.pieceWeightGrams,
      ],
    );
    const row = await tx.get(
      `SELECT b.*,p.code AS product_code,pb.batch_no AS batch_no FROM stock_buckets b
       JOIN master_products p ON p.id=b.product_id LEFT JOIN product_batches pb ON pb.id=b.batch_id
       WHERE b.warehouse_code=? AND b.owner_code=? AND b.product_id=?
         AND b.batch_key=IFNULL(?,'') AND b.grade_key=IFNULL(?,'') AND b.piece_weight_grams=? AND b.is_shadow=0`,
      [
        payload.warehouseCode,
        payload.ownerCode,
        String(before.product_id),
        bucket.batchId,
        bucket.grade,
        bucket.pieceWeightGrams,
      ],
    );
    await audit(tx, actor, {
      action: 'stock.rough_location.update',
      targetId: targetId(payload, bucket, batchNo),
      before: auditValues(before, 'bucket', batchNo),
      after: auditValues(row!, 'bucket', batchNo),
    });
    return result(row!, 'bucket');
  });
}

export async function roughLocationOptions(db: Database, warehouse: string) {
  if (!(await p3_0eReady(db))) throw notMigrated();
  return options(db, warehouse);
}
