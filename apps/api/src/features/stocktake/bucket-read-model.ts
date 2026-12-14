import { stocktakeLineSchema, type StocktakeLine, type StocktakeQuery } from '@wms/contracts';
import type { Database, Row } from '../../db/mysql.ts';

/** 桶层行：快照 + 读数 + 商品/货主/批次展示字段；不拼聚合层。 */
export const bucketLineSelect = `SELECT s.stocktake_id,s.owner_code,s.product_id,s.product_code,s.product_name,
 s.batch_id,s.grade,s.batch_key,s.grade_key,s.piece_weight_grams,s.pieces AS snapshot_pieces,
 r.pieces AS actual_pieces,r.revision,p.model AS product_model,
 o.name AS owner_name,pb.batch_no
 FROM stocktake_bucket_snapshots s
 JOIN stocktake_bucket_readings r USING(stocktake_id,owner_code,product_id,batch_key,grade_key,piece_weight_grams)
 JOIN master_products p ON p.id=s.product_id
 LEFT JOIN master_owners o ON o.code=s.owner_code
 LEFT JOIN product_batches pb ON pb.id=s.batch_id`;

/** 桶键定位（NULL 安全；batch_key/grade_key 是 047/044 的生成列）。 */
export const bucketKeyWhere =
  'owner_code=? AND product_id=? AND batch_key=IFNULL(?,\'\') AND grade_key=IFNULL(?,\'\') AND piece_weight_grams=?';

export function bucketLine(row: Row): StocktakeLine {
  const grams = Number(row.piece_weight_grams);
  const snapshotPieces = Number(row.snapshot_pieces);
  const actual =
    row.actual_pieces === null
      ? null
      : { packages: Number(row.actual_pieces), weightGrams: Number(row.actual_pieces) * grams };
  return stocktakeLineSchema.parse({
    productCode: String(row.product_code),
    productName: String(row.product_name),
    productModel: row.product_model == null ? null : String(row.product_model),
    bucket: {
      ownerCode: String(row.owner_code),
      ownerName: String(row.owner_name ?? row.owner_code),
      batchId: row.batch_id == null ? null : String(row.batch_id),
      batchNo: row.batch_no == null ? null : String(row.batch_no),
      grade: row.grade == null ? null : String(row.grade),
      pieceWeightGrams: grams,
    },
    snapshot: { packages: snapshotPieces, weightGrams: snapshotPieces * grams },
    actual,
    revision: Number(row.revision),
    packagesDelta: actual ? actual.packages - snapshotPieces : null,
    weightDeltaGrams: actual ? actual.weightGrams - snapshotPieces * grams : null,
  });
}

export async function bucketLines(db: Database, id: string, query: StocktakeQuery) {
  // P17-8：桶层同样支持未盘/差异筛选；只收窄返回行，整单统计与回写范围不变。
  const readingFilter =
    query.filter === 'unrecorded'
      ? ' AND r.pieces IS NULL'
      : query.filter === 'changed'
        ? ' AND r.pieces IS NOT NULL AND r.pieces<>s.pieces'
        : '';
  const filter = `(s.product_code LIKE ? OR s.product_name LIKE ? OR pb.batch_no LIKE ? OR o.name LIKE ?)${readingFilter}`;
  const values = [id, `%${query.keyword}%`, `%${query.keyword}%`, `%${query.keyword}%`, `%${query.keyword}%`];
  const from = `FROM stocktake_bucket_snapshots s
    JOIN stocktake_bucket_readings r USING(stocktake_id,owner_code,product_id,batch_key,grade_key,piece_weight_grams)
    JOIN master_products p ON p.id=s.product_id
    LEFT JOIN master_owners o ON o.code=s.owner_code
    LEFT JOIN product_batches pb ON pb.id=s.batch_id`;
  const count = await db.get(`SELECT COUNT(*) AS n ${from} WHERE s.stocktake_id=? AND ${filter}`, values);
  const rows = await db.all(
    `SELECT s.stocktake_id,s.owner_code,s.product_id,s.product_code,s.product_name,s.batch_id,s.grade,
     s.batch_key,s.grade_key,s.piece_weight_grams,s.pieces AS snapshot_pieces,r.pieces AS actual_pieces,
     r.revision,p.model AS product_model,o.name AS owner_name,pb.batch_no
     ${from} WHERE s.stocktake_id=? AND ${filter}
     ORDER BY s.owner_code,s.product_code,s.batch_key,s.grade_key,s.piece_weight_grams LIMIT ? OFFSET ?`,
    [...values, query.pageSize, (query.page - 1) * query.pageSize],
  );
  const total = Number(count?.n ?? 0);
  return { items: rows.map(bucketLine), total, filteredTotal: total };
}

/** 桶层盘点头合计：件数与折克（整数克），口径见 P3_3B2B1_SPEC §4.2。 */
export const bucketTotals = `SELECT s.stocktake_id,COUNT(*) AS total_lines,COUNT(r.pieces) AS recorded,
 SUM(s.pieces) AS sp_pieces,SUM(s.pieces*s.piece_weight_grams) AS sw_grams,
 COALESCE(SUM(r.pieces),0) AS ap_pieces,COALESCE(SUM(r.pieces*s.piece_weight_grams),0) AS aw_grams,
 COALESCE(SUM(r.pieces-s.pieces),0) AS dp_pieces,
 COALESCE(SUM((r.pieces-s.pieces)*s.piece_weight_grams),0) AS dw_grams,
 SUM(IF(r.pieces IS NOT NULL AND r.pieces<>s.pieces,1,0)) AS changed
 FROM stocktake_bucket_snapshots s
 JOIN stocktake_bucket_readings r USING(stocktake_id,owner_code,product_id,batch_key,grade_key,piece_weight_grams)`;
