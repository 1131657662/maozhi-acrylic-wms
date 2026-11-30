import { randomUUID } from 'node:crypto';
import { batchItemSchema, createBatchSchema, updateBatchSchema } from '@wms/contracts';
import type { Database } from '../../db/mysql.ts';
import { audit, type Actor } from '../../shared/audit.ts';
import { AppError } from '../../shared/errors.ts';
import { replayCommand, saveCommand } from '../../shared/idempotency.ts';
import { activeMaster } from '../master-data/catalogs.ts';
import { readBatch } from './read.ts';
import { customFieldsJson, resolveCustomFieldValues } from '../custom-fields/values.ts';
import { syncCustomFieldIndex } from '../custom-fields/index-store.ts';
export { listBatches, readBatch } from './read.ts';

/** 批次必须挂在存在、启用且货主一致的商品上（035 复合外键在库层再兜一层）。 */
async function assertProductOwnership(db: Database, productId: string, ownerCode: string): Promise<void> {
  const product = await db.get(
    `SELECT id,owner_code,active,source_kind FROM master_products
    WHERE id=? AND source_del_flag=0 FOR SHARE`,
    [productId],
  );
  if (!product || product.source_kind === 'sku-spec')
    throw new AppError('BATCH_PRODUCT_NOT_FOUND', '商品不存在', 404);
  if (String(product.owner_code) !== ownerCode)
    throw new AppError('BATCH_OWNER_MISMATCH', '批次货主必须与商品所属货主一致', 422);
  if (Number(product.active) !== 1) throw new AppError('BATCH_PRODUCT_INACTIVE', '商品已停用，不能新建批次', 422);
}

/** 批号在「货主 + 商品」内唯一；035 的 batch_identity_uq 兜底并发写入。 */
async function assertBatchNoFree(
  db: Database,
  ownerCode: string,
  productId: string,
  batchNo: string,
  exceptId?: string,
): Promise<void> {
  const row = await db.get(
    `SELECT id FROM product_batches WHERE owner_code=? AND product_id=? AND batch_no=?${exceptId ? ' AND id<>?' : ''}
    LIMIT 1`,
    [ownerCode, productId, batchNo, ...(exceptId ? [exceptId] : [])],
  );
  if (row) throw new AppError('BATCH_EXISTS', '该货主该商品下已存在相同批号', 422, { batchNo });
}

/** 空串的产地/备注归一为 NULL，避免列表出现空字符串与「—」混用。 */
function normalizeBatchFields<T extends { originPlace?: string | null; memo?: string | null }>(input: T): T {
  const next = { ...input };
  if (next.originPlace === '') next.originPlace = null;
  if (next.memo === '') next.memo = null;
  return next;
}

export async function createBatch(db: Database, input: unknown, actor: Actor, key?: string) {
  const data = normalizeBatchFields(createBatchSchema.parse(input));
  try {
    return await db.transaction(async (tx) => {
      // 幂等键同内容重放返回首次批次，不重复建档（与商品/车辆建档一致）。
      const replay = key
        ? await replayCommand(tx, 'product-batch.create', key, data, actor, batchItemSchema)
        : undefined;
      if (replay) return replay;
      await activeMaster(tx, 'owners', data.ownerCode);
      await assertProductOwnership(tx, data.productId, data.ownerCode);
      await assertBatchNoFree(tx, data.ownerCode, data.productId, data.batchNo);
      // 自定义字段（P2-4）：必填缺失/未知键/停用键在写行前 422。
      const customFields = await resolveCustomFieldValues(tx, 'batch', data.customFields);
      const id = randomUUID();
      await tx.run(
        `INSERT INTO product_batches(id,owner_code,product_id,batch_no,production_date,origin_place,active,memo,custom_fields,created_at,updated_at)
        VALUES(?,?,?,?,?,?,?,?,?,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3))`,
        [
          id,
          data.ownerCode,
          data.productId,
          data.batchNo,
          data.productionDate ?? null,
          data.originPlace ?? null,
          Number(data.active ?? true),
          data.memo ?? null,
          customFieldsJson(customFields),
        ],
      );
      const after = await readBatch(tx, id);
      // P2-5：字段值与搜索索引同一事务。
      await syncCustomFieldIndex(tx, 'batch', id, customFields);
      await audit(tx, actor, { action: 'product-batch.create', targetId: id, before: null, after });
      if (key) await saveCommand(tx, 'product-batch.create', key, data, actor, after);
      return after;
    });
  } catch (error) {
    return batchWriteError(error);
  }
}

export async function updateBatch(db: Database, id: string, input: unknown, actor: Actor) {
  const data = normalizeBatchFields(updateBatchSchema.parse(input));
  try {
    return await db.transaction(async (tx) => {
      const row = await tx.get('SELECT owner_code,product_id FROM product_batches WHERE id=? FOR UPDATE', [id]);
      if (!row) throw new AppError('BATCH_NOT_FOUND', '批次不存在', 404);
      // 货主与商品是批次身份组成：不提供修改入口，尝试改成别的值一律 422。
      if (data.ownerCode !== undefined && data.ownerCode !== String(row.owner_code))
        throw new AppError('BATCH_OWNER_IMMUTABLE', '批次所属货主不可修改', 422);
      if (data.productId !== undefined && data.productId !== String(row.product_id))
        throw new AppError('BATCH_PRODUCT_IMMUTABLE', '批次所属商品不可修改', 422);
      const before = await readBatch(tx, id),
        batchNo = data.batchNo ?? before.batchNo;
      if (data.batchNo !== undefined && data.batchNo !== before.batchNo)
        await assertBatchNoFree(tx, before.ownerCode, before.productId, batchNo, id);
      const productionDate = data.productionDate === undefined ? before.productionDate : data.productionDate,
        originPlace = data.originPlace === undefined ? before.originPlace : (data.originPlace ?? null),
        memo = data.memo === undefined ? before.memo : (data.memo ?? null),
        active = data.active ?? before.active;
      // 未提交自定义字段时保持原值；提交时保留停用字段历史值（P2-4）。
      const customFields =
        data.customFields === undefined
          ? before.customFields
          : await resolveCustomFieldValues(tx, 'batch', data.customFields, before.customFields);
      // 停用只改 active：不物理删除，历史单据与库存仍可读（P2-2 没有单据行引用，P3-3 才落 batch_id）。
      await tx.run(
        `UPDATE product_batches SET batch_no=?,production_date=?,origin_place=?,active=?,memo=?,custom_fields=?,updated_at=UTC_TIMESTAMP(3)
        WHERE id=?`,
        [batchNo, productionDate, originPlace, Number(active), memo, customFieldsJson(customFields), id],
      );
      const after = await readBatch(tx, id);
      await syncCustomFieldIndex(tx, 'batch', id, customFields);
      await audit(tx, actor, { action: 'product-batch.update', targetId: id, before, after });
      return after;
    });
  } catch (error) {
    return batchWriteError(error);
  }
}

function batchWriteError(error: unknown): never {
  if (typeof error === 'object' && error !== null && 'code' in error) {
    if (error.code === 'ER_DUP_ENTRY') throw new AppError('BATCH_EXISTS', '该货主该商品下已存在相同批号', 422);
    // 复合外键 (owner_code,product_id) 兜底：并发下商品被改成别的货主时仍拒绝跨货主批次。
    if (error.code === 'ER_NO_REFERENCED_ROW_2')
      throw new AppError('BATCH_OWNER_MISMATCH', '批次货主必须与商品所属货主一致', 422);
  }
  throw error;
}
