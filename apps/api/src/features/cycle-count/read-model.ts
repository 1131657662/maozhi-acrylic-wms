import {
  cycleCountLineSchema,
  cycleCountListSchema,
  cycleCountRowSchema,
  stockNextUnrecordedSchema,
  type CycleCountQuery,
  type CycleCountLine,
  type CycleCountLineKeyQuery,
} from '@wms/contracts';
import type { Database, Row } from '../../db/mysql.ts';
import { isoDate } from '../../db/dates.ts';
import { decimalSumToGrams, decimalToGrams } from '../../db/weight.ts';
import { p3_0eReady } from '../../db/schema-support.ts';
import { AppError, ensureStatus } from '../../shared/errors.ts';

const aggregateTotals = `SELECT cycle_count_id,COUNT(*) AS total_lines,COUNT(r.packages) AS recorded,
  COALESCE(SUM(s.packages),0) AS sp,COALESCE(SUM(s.weight_tonnes),0) AS sw,
  COALESCE(SUM(r.packages),0) AS ap,COALESCE(SUM(r.weight_tonnes),0) AS aw,
  COALESCE(SUM(r.packages-s.packages),0) AS dp,COALESCE(SUM(r.weight_tonnes-s.weight_tonnes),0) AS dw,
  SUM(IF(r.packages IS NOT NULL AND (r.packages<>s.packages OR r.weight_tonnes<>s.weight_tonnes),1,0)) AS changed
  FROM cycle_count_snapshots s JOIN cycle_count_readings r USING(cycle_count_id,owner_code,product_code)`;

const bucketTotals = `SELECT cycle_count_id,COUNT(*) AS total_lines,COUNT(r.pieces) AS recorded,
  COALESCE(SUM(s.pieces),0) AS sp,COALESCE(SUM(s.pieces*s.piece_weight_grams),0) AS sw,
  COALESCE(SUM(r.pieces),0) AS ap,COALESCE(SUM(r.pieces*s.piece_weight_grams),0) AS aw,
  COALESCE(SUM(r.pieces-s.pieces),0) AS dp,
  COALESCE(SUM((r.pieces-s.pieces)*s.piece_weight_grams),0) AS dw,
  SUM(IF(r.pieces IS NOT NULL AND r.pieces<>s.pieces,1,0)) AS changed
  FROM cycle_count_bucket_snapshots s JOIN cycle_count_bucket_readings r
    USING(cycle_count_id,owner_code,product_code,batch_key,grade_key,piece_weight_grams)`;

function headerSelect() {
  return `SELECT t.*,w.name AS warehouse_name,
    a.total_lines AS a_total,a.recorded AS a_recorded,a.sp AS a_sp,a.sw AS a_sw,a.ap AS a_ap,a.aw AS a_aw,
    a.dp AS a_dp,a.dw AS a_dw,a.changed AS a_changed,
    b.total_lines AS b_total,b.recorded AS b_recorded,b.sp AS b_sp,b.sw AS b_sw,b.ap AS b_ap,b.aw AS b_aw,
    b.dp AS b_dp,b.dw AS b_dw,b.changed AS b_changed,
    (SELECT COUNT(*) FROM cycle_count_cells c WHERE c.cycle_count_id=t.id AND c.released_at IS NULL) AS locked_cells
    FROM cycle_counts t JOIN master_warehouses w ON w.code=t.warehouse_code
    LEFT JOIN (${aggregateTotals} GROUP BY cycle_count_id) a ON a.cycle_count_id=t.id
    LEFT JOIN (${bucketTotals} GROUP BY cycle_count_id) b ON b.cycle_count_id=t.id`;
}

function gramsOf(value: unknown): number {
  return value == null ? 0 : decimalSumToGrams(String(value));
}

export function cycleCountHeader(row: Row) {
  const bucket = row.inventory_layer === 'bucket';
  const total = bucket ? Number(row.b_total ?? 0) : Number(row.a_total ?? 0);
  const recorded = bucket ? Number(row.b_recorded ?? 0) : Number(row.a_recorded ?? 0);
  const changed = bucket ? Number(row.b_changed ?? 0) : Number(row.a_changed ?? 0);
  const snapshotPackages = bucket ? Number(row.b_sp ?? 0) : Number(row.a_sp ?? 0);
  const snapshotWeightGrams = bucket ? Number(row.b_sw ?? 0) : gramsOf(row.a_sw);
  const actualPackages = bucket ? Number(row.b_ap ?? 0) : Number(row.a_ap ?? 0);
  const actualWeightGrams = bucket ? Number(row.b_aw ?? 0) : gramsOf(row.a_aw);
  const packagesDelta = bucket ? Number(row.b_dp ?? 0) : Number(row.a_dp ?? 0);
  const weightDeltaGrams = bucket ? Number(row.b_dw ?? 0) : gramsOf(row.a_dw);
  return cycleCountRowSchema.parse({
    id: row.id,
    number: row.number,
    warehouseCode: row.warehouse_code,
    warehouseName: row.warehouse_name,
    inventoryLayer: bucket ? 'bucket' : 'aggregate',
    cycleType: row.cycle_type,
    scopeKind: row.scope_kind,
    scopeArea: row.scope_area == null ? null : String(row.scope_area),
    samplePercent: row.sample_percent == null ? null : Number(row.sample_percent),
    businessDate: String(row.business_date).slice(0, 10),
    status: row.status,
    snapshotAt: isoDate(row.snapshot_at),
    snapshotHash: row.snapshot_hash,
    revision: Number(row.revision),
    lineCount: total,
    recordedCount: recorded,
    unrecordedCount: Math.max(0, total - recorded),
    changedCount: changed,
    lockedCellCount: Number(row.locked_cells ?? 0),
    snapshotPackages,
    snapshotWeightGrams,
    actualPackages,
    actualWeightGrams,
    packagesDelta,
    weightDeltaGrams,
    createdBy: row.created_by,
    createdAt: isoDate(row.created_at),
    closedAt: row.closed_at == null ? null : isoDate(row.closed_at),
    closeReason: row.close_reason == null ? null : String(row.close_reason),
    operationId: row.operation_id == null ? null : String(row.operation_id),
    nextDueOn: row.next_due_on == null ? null : String(row.next_due_on).slice(0, 10),
  });
}

export async function getCycleCount(db: Database, id: string) {
  if (!(await p3_0eReady(db)))
    throw new AppError('SCHEMA_NOT_MIGRATED', '当前系统还需完成升级后才能使用循环盘点功能，请联系管理员处理。', 409);
  const row = await db.get(`${headerSelect()} WHERE t.id=?`, [id]);
  if (!row) throw new AppError('CYCLE_COUNT_NOT_FOUND', '循环盘点不存在', 404);
  return cycleCountHeader(row);
}

export async function listCycleCounts(db: Database, query: CycleCountQuery) {
  if (!(await p3_0eReady(db)))
    throw new AppError('SCHEMA_NOT_MIGRATED', '当前系统还需完成升级后才能使用循环盘点功能，请联系管理员处理。', 409);
  const where = ['1=1'],
    values: (string | number)[] = [];
  if (query.status) {
    where.push('t.status=?');
    values.push(query.status);
  }
  if (query.warehouseCode) {
    where.push('t.warehouse_code=?');
    values.push(query.warehouseCode);
  }
  if (query.inventoryLayer) {
    where.push('t.inventory_layer=?');
    values.push(query.inventoryLayer);
  }
  if (query.cycleType) {
    where.push('t.cycle_type=?');
    values.push(query.cycleType);
  }
  if (query.dateFrom) {
    where.push('t.business_date>=?');
    values.push(query.dateFrom);
  }
  if (query.dateTo) {
    where.push('t.business_date<=?');
    values.push(query.dateTo);
  }
  if (query.keyword) {
    where.push('t.number LIKE ?');
    values.push(`%${query.keyword}%`);
  }
  // P19（P2-02）：列表按单据是否存在未盘行/差异行在服务端分页前过滤；整单头部统计不变。
  if (query.filter === 'unrecorded') {
    where.push(`(EXISTS (
        SELECT 1 FROM cycle_count_snapshots s
        JOIN cycle_count_readings r USING(cycle_count_id,owner_code,product_code)
        WHERE s.cycle_count_id=t.id AND r.packages IS NULL)
      OR EXISTS (
        SELECT 1 FROM cycle_count_bucket_snapshots s
        JOIN cycle_count_bucket_readings r
          USING(cycle_count_id,owner_code,product_code,batch_key,grade_key,piece_weight_grams)
        WHERE s.cycle_count_id=t.id AND r.pieces IS NULL))`);
  } else if (query.filter === 'changed') {
    where.push(`(EXISTS (
        SELECT 1 FROM cycle_count_snapshots s
        JOIN cycle_count_readings r USING(cycle_count_id,owner_code,product_code)
        WHERE s.cycle_count_id=t.id AND r.packages IS NOT NULL
          AND (r.packages<>s.packages OR r.weight_tonnes<>s.weight_tonnes))
      OR EXISTS (
        SELECT 1 FROM cycle_count_bucket_snapshots s
        JOIN cycle_count_bucket_readings r
          USING(cycle_count_id,owner_code,product_code,batch_key,grade_key,piece_weight_grams)
        WHERE s.cycle_count_id=t.id AND r.pieces IS NOT NULL AND r.pieces<>s.pieces))`);
  }
  const filter = where.join(' AND ');
  const count = await db.get(`SELECT COUNT(*) AS n FROM cycle_counts t WHERE ${filter}`, values);
  const rows = await db.all(
    `${headerSelect()} WHERE ${filter} ORDER BY t.business_date DESC,t.created_at DESC,t.id DESC LIMIT ? OFFSET ?`,
    [...values, query.pageSize, (query.page - 1) * query.pageSize],
  );
  return cycleCountListSchema.parse({ items: rows.map(cycleCountHeader), total: Number(count?.n ?? 0) });
}

function aggregateLine(row: Row): CycleCountLine {
  const snapshot = { packages: Number(row.packages), weightGrams: decimalToGrams(row.weight_tonnes) };
  const actual =
    row.actual_packages == null
      ? null
      : { packages: Number(row.actual_packages), weightGrams: decimalToGrams(row.actual_tonnes) };
  return cycleCountLineSchema.parse({
    ownerCode: row.owner_code,
    ownerName: row.owner_name,
    productCode: row.product_code,
    productName: row.product_name,
    productModel: row.product_model == null ? null : String(row.product_model),
    snapshot,
    actual,
    revision: Number(row.revision),
    packagesDelta: actual ? actual.packages - snapshot.packages : null,
    weightDeltaGrams: actual ? actual.weightGrams - snapshot.weightGrams : null,
    zeroBook: snapshot.packages === 0 && snapshot.weightGrams === 0,
    weightSource: row.weight_source == null ? null : String(row.weight_source),
  });
}

function bucketLine(row: Row): CycleCountLine {
  const grams = Number(row.piece_weight_grams);
  const snapshot = { packages: Number(row.pieces), weightGrams: Number(row.pieces) * grams };
  const actual =
    row.actual_pieces == null
      ? null
      : { packages: Number(row.actual_pieces), weightGrams: Number(row.actual_pieces) * grams };
  return cycleCountLineSchema.parse({
    ownerCode: row.owner_code,
    ownerName: row.owner_name,
    productCode: row.product_code,
    productName: row.product_name,
    productModel: row.product_model == null ? null : String(row.product_model),
    bucket: {
      batchId: row.batch_id == null ? null : String(row.batch_id),
      batchNo: row.batch_no == null ? null : String(row.batch_no),
      grade: row.grade == null ? null : String(row.grade),
      pieceWeightGrams: grams,
    },
    snapshot,
    actual,
    revision: Number(row.revision),
    packagesDelta: actual ? actual.packages - snapshot.packages : null,
    weightDeltaGrams: actual ? actual.weightGrams - snapshot.weightGrams : null,
    zeroBook: false,
  });
}

const aggregateLineSelect = `SELECT s.cycle_count_id,s.owner_code,o.name AS owner_name,s.product_code,s.product_name,p.model AS product_model,
  s.packages,s.weight_tonnes,r.packages AS actual_packages,r.weight_tonnes AS actual_tonnes,r.revision,r.weight_source
  FROM cycle_count_snapshots s JOIN cycle_count_readings r USING(cycle_count_id,owner_code,product_code)
  JOIN master_products p ON p.code=s.product_code JOIN master_owners o ON o.code=s.owner_code`;
const bucketLineSelect = `SELECT s.cycle_count_id,s.owner_code,o.name AS owner_name,s.product_code,s.product_name,p.model AS product_model,
  s.batch_id,pb.batch_no,s.grade,s.piece_weight_grams,s.pieces,r.pieces AS actual_pieces,r.revision
  FROM cycle_count_bucket_snapshots s
  JOIN cycle_count_bucket_readings r
    USING(cycle_count_id,owner_code,product_code,batch_key,grade_key,piece_weight_grams)
  JOIN master_products p ON p.code=s.product_code JOIN master_owners o ON o.code=s.owner_code
  LEFT JOIN product_batches pb ON pb.id=s.batch_id`;

export async function cycleCountLines(db: Database, id: string, query: CycleCountQuery) {
  const head = await getCycleCount(db, id);
  const bucket = head.inventoryLayer === 'bucket';
  const nextUnrecorded = await nextCycleUnrecorded(db, id, bucket);
  const from = `FROM (${bucket ? bucketLineSelect : aggregateLineSelect}) s`;
  // P17-8：服务端分页前过滤；整单统计（详情/预览）与回写范围不变。
  const readingFilter =
    query.filter === 'unrecorded'
      ? bucket
        ? ' AND s.actual_pieces IS NULL'
        : ' AND s.actual_packages IS NULL'
      : query.filter === 'changed'
        ? bucket
          ? ' AND s.actual_pieces IS NOT NULL AND s.actual_pieces<>s.pieces'
          : ' AND s.actual_packages IS NOT NULL AND (s.actual_packages<>s.packages OR s.actual_tonnes<>s.weight_tonnes)'
        : '';
  const filter = `s.cycle_count_id=? AND (s.product_code LIKE ? OR s.product_name LIKE ? OR s.product_model LIKE ?)${readingFilter}`;
  const values = [id, `%${query.keyword}%`, `%${query.keyword}%`, `%${query.keyword}%`];
  const count = await db.get(`SELECT COUNT(*) AS n ${from} WHERE ${filter}`, values);
  const rows = await db.all(
    `SELECT * ${from} WHERE ${filter}
      ORDER BY s.owner_code,s.product_code${bucket ? ',s.batch_id,s.grade,s.piece_weight_grams' : ''}
      LIMIT ? OFFSET ?`,
    [...values, query.pageSize, (query.page - 1) * query.pageSize],
  );
  const total = Number(count?.n ?? 0);
  return {
    items: rows.map(bucket ? bucketLine : aggregateLine),
    total,
    filteredTotal: total,
    nextUnrecorded,
  };
}

/** P19：整单下一未盘定位（连续录入跨页）；只含身份/顺序/剩余数量，不含账面与差异。 */
async function nextCycleUnrecorded(db: Database, id: string, bucket: boolean) {
  const rows = bucket
    ? await db.all(
        `SELECT t.* FROM (
          SELECT s.owner_code AS ownerCode,s.product_code AS productCode,s.batch_id AS batchId,s.grade AS grade,
            s.piece_weight_grams AS pieceWeightGrams,r.pieces AS actual,
            ROW_NUMBER() OVER (ORDER BY s.owner_code,s.product_code,s.batch_id,s.grade,s.piece_weight_grams) AS position
          FROM cycle_count_bucket_snapshots s
          JOIN cycle_count_bucket_readings r
            USING(cycle_count_id,owner_code,product_code,batch_key,grade_key,piece_weight_grams)
          WHERE s.cycle_count_id=?) t
        WHERE t.actual IS NULL ORDER BY t.position`,
        [id],
      )
    : await db.all(
        `SELECT t.* FROM (
          SELECT s.owner_code AS ownerCode,s.product_code AS productCode,r.packages AS actual,
            ROW_NUMBER() OVER (ORDER BY s.owner_code,s.product_code) AS position
          FROM cycle_count_snapshots s
          JOIN cycle_count_readings r USING(cycle_count_id,owner_code,product_code)
          WHERE s.cycle_count_id=?) t
        WHERE t.actual IS NULL ORDER BY t.position`,
        [id],
      );
  if (!rows.length) return null;
  const first = rows[0]!;
  return stockNextUnrecordedSchema.parse({
    layer: bucket ? 'bucket' : 'aggregate',
    productCode: String(first.productCode),
    ownerCode: String(first.ownerCode),
    ...(bucket
      ? {
          batchId: first.batchId == null ? null : String(first.batchId),
          grade: first.grade == null ? null : String(first.grade),
          pieceWeightGrams: Number(first.pieceWeightGrams),
        }
      : {}),
    position: Number(first.position) - 1,
    remaining: rows.length,
  });
}

/** 聚合层单行读取（保存读数用）：返回行身份与当前版本。 */
export async function aggregateReadingLine(db: Database, id: string, ownerCode: string, productCode: string) {
  return db.get(
    `${aggregateLineSelect} WHERE s.cycle_count_id=? AND s.owner_code=? AND s.product_code=?`,
    [id, ownerCode, productCode],
  );
}
export async function bucketReadingLine(
  db: Database,
  id: string,
  key: { ownerCode: string; productCode: string; batchId: string | null; grade: string | null; pieceWeightGrams: number },
) {
  return db.get(
    `${bucketLineSelect} WHERE s.cycle_count_id=? AND s.owner_code=? AND s.product_code=?
      AND s.batch_key=IFNULL(?,'') AND s.grade_key=IFNULL(?,'') AND s.piece_weight_grams=?`,
    [id, key.ownerCode, key.productCode, key.batchId, key.grade, key.pieceWeightGrams],
  );
}

/**
 * P6-4 读数刷新：按完整行身份直接取行，不依赖商品关键词分页。
 * 聚合层 2 键（ownerCode+productCode）；桶层 5 键（再加 batchId/grade/pieceWeightGrams）。
 * 只读；层与参数不匹配 422，行不在本次快照 422，单据不存在 404。
 */
export async function cycleCountLineByKey(
  db: Database,
  id: string,
  key: CycleCountLineKeyQuery,
): Promise<CycleCountLine> {
  const head = await getCycleCount(db, id);
  if (head.inventoryLayer === 'aggregate') {
    ensureStatus(
      key.batchId === undefined && key.grade === undefined && key.pieceWeightGrams === undefined,
      'CYCLE_COUNT_LAYER_MISMATCH',
      '这张单按包数和吨数盘点，按完整行身份查询不需要填写批号、等级或单件重量。',
      422,
    );
    const row = await aggregateReadingLine(db, id, key.ownerCode, key.productCode);
    ensureStatus(row, 'CYCLE_COUNT_LINE_MISSING', '该盘点行不在本次抽盘范围中，请刷新明细', 422);
    return aggregateLine(row);
  }
  ensureStatus(
    key.pieceWeightGrams !== undefined,
    'CYCLE_COUNT_LAYER_MISMATCH',
    '请在这张循环盘点单中选中要清点的商品，核对批号、等级和单件重量。',
    422,
  );
  const row = await bucketReadingLine(db, id, {
    ownerCode: key.ownerCode,
    productCode: key.productCode,
    batchId: key.batchId ?? null,
    grade: key.grade ?? null,
    pieceWeightGrams: key.pieceWeightGrams,
  });
  ensureStatus(row, 'CYCLE_COUNT_LINE_MISSING', '该盘点行不在本次抽盘范围中，请刷新明细', 422);
  return bucketLine(row);
}
export { aggregateLine, bucketLine };
