import {
  stocktakeInProgressSummarySchema,
  stocktakeSchema,
  stocktakeLineSchema,
  stockNextUnrecordedSchema,
  type StocktakeQuery,
} from '@wms/contracts';
import type { Database, Row } from '../../db/mysql.ts';
import { isoDate } from '../../db/dates.ts';
import { decimalSumToGrams, decimalToGrams } from '../../db/weight.ts';
import { stocktakeLayersReady } from '../../db/schema-support.ts';
import { AppError } from '../../shared/errors.ts';
import { bucketLines, bucketTotals } from './bucket-read-model.ts';
import { discoveryMetadata, discoveryTotals } from './discovery-read.ts';
import { combinedLines } from './combined-lines.ts';
import { isBlindHidden } from './visibility.ts';

const aggregateTotals = `SELECT s.stocktake_id,COUNT(*) AS total_lines,COUNT(r.packages) AS recorded,
 SUM(s.packages) AS sp,SUM(s.weight_tonnes) AS sw,COALESCE(SUM(r.packages),0) AS ap,
 COALESCE(SUM(r.weight_tonnes),0) AS aw,
 COALESCE(SUM(r.packages-s.packages),0) AS dp,COALESCE(SUM(r.weight_tonnes-s.weight_tonnes),0) AS dw,
 SUM(IF(r.packages IS NOT NULL AND (r.packages<>s.packages OR r.weight_tonnes<>s.weight_tonnes),1,0)) AS changed
 FROM stocktake_snapshots s JOIN stocktake_readings r USING(stocktake_id,product_code)`;

const bucketFieldNames = [
  'total_lines',
  'recorded',
  'sp_pieces',
  'sw_grams',
  'ap_pieces',
  'aw_grams',
  'dp_pieces',
  'dw_grams',
  'changed',
] as const;

async function headerSelect(db: Database): Promise<string> {
  const layered = await stocktakeLayersReady(db);
  const bucketFields = bucketFieldNames
    .map((name) => (layered ? `b.${name} AS b_${name}` : `NULL AS b_${name}`))
    .join(',');
  const bucketJoin = layered
    ? `LEFT JOIN (${bucketTotals} GROUP BY stocktake_id) b ON b.stocktake_id=t.id`
    : '';
  return `SELECT t.*,w.name AS warehouse_name,a.*,${bucketFields},
  d.discovery_count,d.discovery_packages,d.discovery_grams,d.discovery_changed,
  v.actor AS voided_by FROM stocktakes t
  JOIN master_warehouses w ON w.code=t.warehouse_code
  LEFT JOIN (${aggregateTotals} GROUP BY stocktake_id) a ON a.stocktake_id=t.id
  ${bucketJoin}
  LEFT JOIN (${discoveryTotals}) d ON d.stocktake_id=t.id
  LEFT JOIN operation_log v ON v.id=(
    SELECT MAX(v2.id) FROM operation_log v2 WHERE v2.action='stocktake.void' AND v2.target_id=t.id)`;
}

function header(row: Row) {
  const layer = row.inventory_layer === 'bucket' ? 'bucket' : 'aggregate';
  const bucket = layer === 'bucket';
  const discoveryCount = Number(row.discovery_count ?? 0);
  const discoveryPackages = Number(row.discovery_packages ?? 0);
  const discoveryGrams = Number(row.discovery_grams ?? 0);
  const totalLines = bucket ? Number(row.b_total_lines ?? 0) : Number(row.total_lines ?? 0);
  const recorded = bucket ? Number(row.b_recorded ?? 0) : Number(row.recorded ?? 0);
  const changed = bucket ? Number(row.b_changed ?? 0) : Number(row.changed ?? 0);
  const lineCount = totalLines + discoveryCount;
  const recordedCount = recorded + discoveryCount;
  return stocktakeSchema.parse({
    id: row.id,
    number: row.number,
    warehouseCode: row.warehouse_code,
    warehouseName: row.warehouse_name,
    scope: row.scope_kind,
    inventoryLayer: layer,
    mode: row.mode ?? 'open',
    revealedAt: row.revealed_at ? isoDate(row.revealed_at) : null,
    status: row.status,
    snapshotAt: isoDate(row.snapshot_at),
    snapshotHash: row.snapshot_hash,
    revision: Number(row.revision),
    lineCount,
    recordedCount,
    changedCount: changed + Number(row.discovery_changed ?? 0),
    unrecordedCount: Math.max(0, lineCount - recordedCount),
    createdBy: row.created_by,
    closedAt: row.closed_at ? isoDate(row.closed_at) : null,
    closeReason: row.close_reason,
    voidedBy: row.voided_by == null ? null : String(row.voided_by),
    operationId: row.operation_id,
    snapshotPackages: bucket ? Number(row.b_sp_pieces ?? 0) : Number(row.sp ?? 0),
    snapshotWeightGrams: bucket ? Number(row.b_sw_grams ?? 0) : decimalSumToGrams(row.sw ?? '0.0000'),
    actualPackages: (bucket ? Number(row.b_ap_pieces ?? 0) : Number(row.ap ?? 0)) + discoveryPackages,
    actualWeightGrams:
      (bucket ? Number(row.b_aw_grams ?? 0) : decimalSumToGrams(row.aw ?? '0.0000')) + discoveryGrams,
    packagesDelta: (bucket ? Number(row.b_dp_pieces ?? 0) : Number(row.dp ?? 0)) + discoveryPackages,
    weightDeltaGrams:
      (bucket ? Number(row.b_dw_grams ?? 0) : decimalSumToGrams(row.dw ?? '0.0000')) + discoveryGrams,
  });
}

export async function getStocktake(db: Database, id: string) {
  const row = await db.get(`${await headerSelect(db)} WHERE t.id=?`, [id]);
  if (!row) throw new AppError('STOCKTAKE_NOT_FOUND', '盘点单不存在', 404);
  return header(row);
}

export async function listStocktakes(db: Database, query: StocktakeQuery) {
  const layered = await stocktakeLayersReady(db);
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
  if (query.keyword) {
    where.push('t.number LIKE ?');
    values.push(`%${query.keyword}%`);
  }
  if (query.inventoryLayer) {
    if (layered) {
      where.push('t.inventory_layer=?');
      values.push(query.inventoryLayer);
    } else if (query.inventoryLayer === 'bucket') {
      where.push('1=0');
    }
  }
  const filter = where.join(' AND ');
  // 计数失败不冒充总数：省略 total 并给 countStatus=unavailable，本页仍返回、可重试。
  let total: number | undefined;
  let countStatus: 'ok' | 'unavailable' = 'ok';
  try {
    total = Number((await db.get(`SELECT COUNT(*) AS n FROM stocktakes t WHERE ${filter}`, values))?.n ?? 0);
  } catch {
    countStatus = 'unavailable';
  }
  const rows = await db.all(
    `${await headerSelect(db)} WHERE ${filter} ORDER BY t.snapshot_at DESC,t.id DESC LIMIT ? OFFSET ?`,
    [...values, query.pageSize, (query.page - 1) * query.pageSize],
  );
  return {
    items: rows.map(header),
    ...(total === undefined ? {} : { total }),
    countStatus,
    inProgressSummary: await stocktakeInProgressSummary(db),
  };
}

/**
 * 进行中盘点摘要：不受列表筛选影响；每个受影响仓库一行。
 * 摘要失败只标记 unavailable，不阻断列表；盲盘未揭示不返回差异行数。
 */
export async function stocktakeInProgressSummary(db: Database) {
  try {
    const rows = await db.all(`${await headerSelect(db)} WHERE t.status='counting' ORDER BY t.snapshot_at,t.id`);
    const now = Date.now();
    return stocktakeInProgressSummarySchema.parse({
      status: 'ok',
      items: rows.map((row) => {
        const take = header(row);
        const started = Date.parse(take.snapshotAt);
        const minutes = Number.isFinite(started) ? Math.max(0, Math.floor((now - started) / 60_000)) : 0;
        return {
          id: take.id,
          number: take.number,
          warehouseCode: take.warehouseCode,
          warehouseName: take.warehouseName,
          inventoryLayer: take.inventoryLayer,
          mode: take.mode,
          startedAt: take.snapshotAt,
          pausedHours: Math.round(minutes / 6) / 10,
          lineCount: take.lineCount,
          recordedCount: take.recordedCount,
          unrecordedCount: Math.max(0, take.lineCount - take.recordedCount),
          ...(isBlindHidden(take) ? {} : { changedCount: take.changedCount }),
          overdue: minutes > 24 * 60,
        };
      }),
    });
  } catch {
    return { status: 'unavailable' as const, items: [] };
  }
}

export function reading(row: Row) {
  const snapshot = { packages: Number(row.packages), weightGrams: decimalToGrams(row.weight_tonnes) };
  const actual =
    row.actual_packages === null
      ? null
      : { packages: Number(row.actual_packages), weightGrams: decimalToGrams(row.actual_tonnes) };
  return stocktakeLineSchema.parse({
    ...(row.discovery_id ? { discovery: discoveryMetadata(row) } : {}),
    productCode: row.product_code,
    productName: row.product_name,
    snapshot,
    actual,
    revision: Number(row.revision),
    packagesDelta: actual ? actual.packages - snapshot.packages : null,
    weightDeltaGrams: actual ? actual.weightGrams - snapshot.weightGrams : null,
    weightSource: row.weight_source == null ? null : String(row.weight_source),
  });
}

export const lineSelect = `SELECT s.*,r.packages AS actual_packages,r.weight_tonnes AS actual_tonnes,r.revision,
 r.weight_source AS weight_source
 FROM stocktake_snapshots s JOIN stocktake_readings r USING(stocktake_id,product_code)`;

/**
 * P19：整单下一未盘定位（连续录入跨页）。
 * 按 lines 查询的整单排序取第一条未盘行；只含身份/顺序/剩余数量，不含账面与差异
 * （盲盘未揭示也不泄露账面/差异/均重）。
 */
async function nextUnrecordedLocator(db: Database, id: string, take: Awaited<ReturnType<typeof getStocktake>>) {
  if (take.inventoryLayer === 'bucket') {
    const rows = await db.all(
      `SELECT t.* FROM (
        SELECT s.owner_code AS ownerCode,s.product_code AS productCode,s.batch_id AS batchId,s.grade AS grade,
          s.piece_weight_grams AS pieceWeightGrams,r.pieces AS actual,
          ROW_NUMBER() OVER (ORDER BY s.owner_code,s.product_code,s.batch_key,s.grade_key,s.piece_weight_grams) AS position
        FROM stocktake_bucket_snapshots s
        JOIN stocktake_bucket_readings r
          USING(stocktake_id,owner_code,product_id,batch_key,grade_key,piece_weight_grams)
        WHERE s.stocktake_id=?) t
      WHERE t.actual IS NULL ORDER BY t.position`,
      [id],
    );
    if (!rows.length) return null;
    const first = rows[0]!;
    return stockNextUnrecordedSchema.parse({
      layer: 'bucket',
      productCode: String(first.productCode),
      ownerCode: String(first.ownerCode),
      batchId: first.batchId == null ? null : String(first.batchId),
      grade: first.grade == null ? null : String(first.grade),
      pieceWeightGrams: Number(first.pieceWeightGrams),
      position: Number(first.position) - 1,
      remaining: rows.length,
    });
  }
  const rows = await db.all(
    `SELECT t.productCode,t.position FROM (
      SELECT x.product_code AS productCode,x.actual_packages AS actual,
        ROW_NUMBER() OVER (ORDER BY x.product_code) AS position
      FROM (${combinedLines}) x
    ) t WHERE t.actual IS NULL ORDER BY t.position`,
    [id, id],
  );
  if (!rows.length) return null;
  const first = rows[0]!;
  return stockNextUnrecordedSchema.parse({
    layer: 'aggregate',
    productCode: String(first.productCode),
    ownerCode: null,
    position: Number(first.position) - 1,
    remaining: rows.length,
  });
}

export async function stocktakeLines(db: Database, id: string, query: StocktakeQuery) {
  const take = await getStocktake(db, id);
  const nextUnrecorded = await nextUnrecordedLocator(db, id, take);
  if (take.inventoryLayer === 'bucket') return { ...(await bucketLines(db, id, query)), nextUnrecorded };
  // P17-8：只在分页前收窄返回行；整单统计（详情/预览）与回写范围不变。
  const readingFilter =
    query.filter === 'unrecorded'
      ? ' AND s.actual_packages IS NULL'
      : query.filter === 'changed'
        ? ' AND s.actual_packages IS NOT NULL AND (s.actual_packages<>s.packages OR s.actual_tonnes<>s.weight_tonnes)'
        : '';
  const filter = `(s.product_code LIKE ? OR s.product_name LIKE ?)${readingFilter}`;
  const values = [id, id, `%${query.keyword}%`, `%${query.keyword}%`];
  const from = `FROM (${combinedLines}) s WHERE ${filter}`;
  const count = await db.get(`SELECT COUNT(*) AS n ${from}`, values);
  const rows = await db.all(`SELECT s.* ${from} ORDER BY s.product_code LIMIT ? OFFSET ?`, [
    ...values,
    query.pageSize,
    (query.page - 1) * query.pageSize,
  ]);
  const total = Number(count?.n ?? 0);
  return { items: rows.map(reading), total, filteredTotal: total, nextUnrecorded };
}
