import { batchItemSchema, batchListQuerySchema, batchPageSchema, type BatchListQuery } from '@wms/contracts';
import type { Database, Row } from '../../db/mysql.ts';
import { isoDate } from '../../db/dates.ts';
import { AppError } from '../../shared/errors.ts';
import { likePattern } from '../master-data/search-query.ts';
import { storedCustomFields } from '../custom-fields/values.ts';
import { resolveCustomFieldFilters, takeCustomFieldFilters, type CustomFieldPredicate } from '../custom-fields/filter.ts';

/**
 * 批次读模型（P2-2）：批次只与 master_products / master_owners 关联。
 * 商品内部 UUID 用于接口关联，界面只显示品名 + 规格；货主只显示名称（不展示货主编码）。
 */
const batchSelect = `SELECT b.id,b.owner_code,o.name AS owner_name,b.product_id,p.name AS product_name,
  p.model AS product_model,b.batch_no,b.production_date,b.origin_place,b.active,b.memo,b.custom_fields,b.updated_at
  FROM product_batches b
  JOIN master_owners o ON o.code=b.owner_code
  JOIN master_products p ON p.id=b.product_id`;

function batchItem(row: Row) {
  return batchItemSchema.parse({
    id: row.id,
    ownerCode: row.owner_code,
    ownerName: row.owner_name ?? null,
    productId: row.product_id,
    productName: row.product_name,
    productModel: row.product_model ?? null,
    batchNo: row.batch_no,
    productionDate: typeof row.production_date === 'string' ? row.production_date : null,
    originPlace: row.origin_place ?? null,
    active: Number(row.active) === 1,
    memo: row.memo ?? null,
    customFields: storedCustomFields(row.custom_fields),
    updatedAt: isoDate(row.updated_at),
  });
}

/** 筛选（P2_SPEC §3.3）：货主、商品品名/规格、批号、生产日期区间、状态；P2-5 追加自定义字段值。 */
function batchFilter(query: BatchListQuery, customPredicates: CustomFieldPredicate[] = []) {
  const clauses: string[] = [];
  const values: string[] = [];
  if (query.productId) {
    clauses.push('b.product_id=?');
    values.push(query.productId);
  }
  // 与商品列表一致：默认只看启用货主；显式 owner 参数按所选货主（含停用）查。
  if (query.owner?.length) {
    clauses.push(`b.owner_code IN (${query.owner.map(() => '?').join(',')})`);
    values.push(...query.owner);
  } else clauses.push('b.owner_code IN (SELECT code FROM master_owners WHERE active=1)');
  if (query.batchNo) {
    clauses.push("b.batch_no LIKE ? ESCAPE '!'");
    values.push(likePattern(query.batchNo));
  }
  if (query.keyword) {
    clauses.push("(p.name LIKE ? ESCAPE '!' OR p.model LIKE ? ESCAPE '!')");
    values.push(likePattern(query.keyword), likePattern(query.keyword));
  }
  if (query.productionFrom) {
    clauses.push('b.production_date>=?');
    values.push(query.productionFrom);
  }
  if (query.productionTo) {
    clauses.push('b.production_date<=?');
    values.push(query.productionTo);
  }
  if (query.status !== 'all') clauses.push(`b.active=${query.status === 'active' ? 1 : 0}`);
  for (const predicate of customPredicates) {
    clauses.push(predicate.sql);
    values.push(...(predicate.values as string[]));
  }
  return { sql: clauses.join(' AND '), values };
}

export async function listBatches(db: Database, input: unknown) {
  // P2-5：`cf.<fieldKey>=值` 先摘出来，其余参数按批次列表严格 schema 解析。
  const { query: raw, filters } = takeCustomFieldFilters(input);
  const query = batchListQuerySchema.parse(raw);
  return db.readSnapshot(async (tx) => {
    const customPredicates = await resolveCustomFieldFilters(tx, 'batch', filters, 'b.id');
    const filter = batchFilter(query, customPredicates);
    const total = Number(
      (
        await tx.get(
          `SELECT COUNT(*) AS n FROM product_batches b
          JOIN master_owners o ON o.code=b.owner_code JOIN master_products p ON p.id=b.product_id
          WHERE ${filter.sql}`,
          filter.values,
        )
      )?.n,
    );
    // 建档时间倒序（新建批次在第一页），同一毫秒用 id 兜底保证分页稳定。
    const rows = await tx.all(`${batchSelect} WHERE ${filter.sql} ORDER BY b.created_at DESC,b.id LIMIT ? OFFSET ?`, [
      ...filter.values,
      query.pageSize,
      (query.page - 1) * query.pageSize,
    ]);
    return batchPageSchema.parse({
      items: rows.map(batchItem),
      total,
      page: query.page,
      pageSize: query.pageSize,
    });
  });
}

export async function readBatch(db: Database, id: string) {
  const row = await db.get(`${batchSelect} WHERE b.id=?`, [id]);
  if (!row) throw new AppError('BATCH_NOT_FOUND', '批次不存在', 404);
  return batchItem(row);
}
