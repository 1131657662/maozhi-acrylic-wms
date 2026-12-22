import {
  inventoryLayerLabel,
  reportCountVarianceRowSchema,
  reportCountVarianceTotalsSchema,
  type ReportCountVarianceQuery,
  type ReportCountVarianceRow,
  type ReportCountVarianceTotals,
} from '@wms/contracts';
import type { Database, Row } from '../../db/mysql.ts';
import { AppError } from '../../shared/errors.ts';
import { hash } from '../../shared/hash.ts';
import { isoDate } from '../../db/dates.ts';
import { pageResult, rowToken } from '../web-lists/query.ts';
import { resolveOwnerScope } from '../master-data/owner-filter.ts';
import { p3_0eReady, stocktakeLayersReady } from '../../db/schema-support.ts';
import { rememberReportSnapshot, reportSnapshot } from './snapshot.ts';
import { shanghaiToday } from './derived-common.ts';
import { kpi, metaBlock, relatedFor, summary } from './envelope.ts';
import { loadProductModels } from './product-models.ts';

interface SourceRow extends Row {}
interface NormalizedRow extends ReportCountVarianceRow {
  lineCount: number;
  differenceLineCount: number;
}

const aggregateStocktake = `SELECT 'stocktake' AS countKind,t.id AS documentId,t.number AS documentNo,
  DATE(DATE_ADD(t.snapshot_at,INTERVAL 8 HOUR)) AS countDate,t.status AS status,
  t.warehouse_code AS warehouseCode,COALESCE(w.name,t.warehouse_code) AS warehouseName,
  p.owner_code AS ownerCode,COALESCE(o.name,'历史未记录') AS ownerName,
  s.product_code AS productCode,p.name AS productName,'aggregate' AS inventoryLayer,
  s.packages AS bookPackages,ROUND(s.weight_tonnes*1000000) AS bookGrams,
  r.packages AS actualPackages,ROUND(r.weight_tonnes*1000000) AS actualGrams,
  1 AS lineCount,
  IF(r.packages IS NOT NULL AND (r.packages<>s.packages OR r.weight_tonnes<>s.weight_tonnes),1,0) AS differenceLineCount,
  op.actor AS confirmedBy,op.created_at AS confirmedAt
  FROM stocktakes t
  JOIN stocktake_snapshots s ON s.stocktake_id=t.id
  JOIN stocktake_readings r ON r.stocktake_id=s.stocktake_id AND r.product_code=s.product_code
  JOIN master_products p ON p.code=s.product_code
  LEFT JOIN master_owners o ON o.code=p.owner_code
  LEFT JOIN master_warehouses w ON w.code=t.warehouse_code
  LEFT JOIN inventory_operations op ON op.id=t.operation_id
  WHERE t.status IN ('counting','completed')
    AND DATE(DATE_ADD(t.snapshot_at,INTERVAL 8 HOUR)) BETWEEN ? AND ?`;

const discoveryStocktake = `SELECT 'stocktake' AS countKind,t.id AS documentId,t.number AS documentNo,
  DATE(DATE_ADD(t.snapshot_at,INTERVAL 8 HOUR)) AS countDate,t.status AS status,
  t.warehouse_code AS warehouseCode,COALESCE(w.name,t.warehouse_code) AS warehouseName,
  p.owner_code AS ownerCode,COALESCE(o.name,'历史未记录') AS ownerName,
  d.product_code AS productCode,p.name AS productName,'aggregate' AS inventoryLayer,
  0 AS bookPackages,0 AS bookGrams,d.packages AS actualPackages,d.weight_grams AS actualGrams,
  1 AS lineCount,1 AS differenceLineCount,op.actor AS confirmedBy,op.created_at AS confirmedAt
  FROM stocktake_discovery_lines d
  JOIN stocktakes t ON t.id=d.stocktake_id
  JOIN master_products p ON p.code=d.product_code
  LEFT JOIN master_owners o ON o.code=p.owner_code
  LEFT JOIN master_warehouses w ON w.code=t.warehouse_code
  LEFT JOIN inventory_operations op ON op.id=t.operation_id
  WHERE t.status IN ('counting','completed')
    AND DATE(DATE_ADD(t.snapshot_at,INTERVAL 8 HOUR)) BETWEEN ? AND ?`;

const bucketStocktake = `SELECT 'stocktake' AS countKind,t.id AS documentId,t.number AS documentNo,
  DATE(DATE_ADD(t.snapshot_at,INTERVAL 8 HOUR)) AS countDate,t.status AS status,
  t.warehouse_code AS warehouseCode,COALESCE(w.name,t.warehouse_code) AS warehouseName,
  b.owner_code AS ownerCode,COALESCE(o.name,'历史未记录') AS ownerName,
  b.product_code AS productCode,b.product_name AS productName,'bucket' AS inventoryLayer,
  SUM(b.pieces) AS bookPackages,SUM(b.pieces*b.piece_weight_grams) AS bookGrams,
  CASE WHEN COUNT(r.pieces)=COUNT(*) THEN SUM(r.pieces) END AS actualPackages,
  CASE WHEN COUNT(r.pieces)=COUNT(*) THEN SUM(r.pieces*b.piece_weight_grams) END AS actualGrams,
  COUNT(*) AS lineCount,
  SUM(IF(r.pieces IS NOT NULL AND r.pieces<>b.pieces,1,0)) AS differenceLineCount,
  op.actor AS confirmedBy,op.created_at AS confirmedAt
  FROM stocktake_bucket_snapshots b
  JOIN stocktake_bucket_readings r ON r.stocktake_id=b.stocktake_id AND r.owner_code=b.owner_code
    AND r.product_id=b.product_id AND r.batch_key=b.batch_key AND r.grade_key=b.grade_key
    AND r.piece_weight_grams=b.piece_weight_grams
  JOIN stocktakes t ON t.id=b.stocktake_id
  JOIN master_owners o ON o.code=b.owner_code
  LEFT JOIN master_warehouses w ON w.code=t.warehouse_code
  LEFT JOIN inventory_operations op ON op.id=t.operation_id
  WHERE t.status IN ('counting','completed')
    AND DATE(DATE_ADD(t.snapshot_at,INTERVAL 8 HOUR)) BETWEEN ? AND ?
  GROUP BY t.id,t.number,t.snapshot_at,t.status,t.warehouse_code,w.name,b.owner_code,o.name,
    b.product_code,b.product_name,op.actor,op.created_at`;

const aggregateCycle = `SELECT 'cycle-count' AS countKind,c.id AS documentId,c.number AS documentNo,
  c.business_date AS countDate,c.status AS status,
  c.warehouse_code AS warehouseCode,COALESCE(w.name,c.warehouse_code) AS warehouseName,
  s.owner_code AS ownerCode,COALESCE(o.name,'历史未记录') AS ownerName,
  s.product_code AS productCode,s.product_name AS productName,'aggregate' AS inventoryLayer,
  s.packages AS bookPackages,ROUND(s.weight_tonnes*1000000) AS bookGrams,
  r.packages AS actualPackages,ROUND(r.weight_tonnes*1000000) AS actualGrams,
  1 AS lineCount,
  IF(r.packages IS NOT NULL AND (r.packages<>s.packages OR r.weight_tonnes<>s.weight_tonnes),1,0) AS differenceLineCount,
  op.actor AS confirmedBy,op.created_at AS confirmedAt
  FROM cycle_counts c
  JOIN cycle_count_snapshots s ON s.cycle_count_id=c.id
  JOIN cycle_count_readings r ON r.cycle_count_id=s.cycle_count_id AND r.owner_code=s.owner_code
    AND r.product_code=s.product_code
  JOIN master_owners o ON o.code=s.owner_code
  LEFT JOIN master_warehouses w ON w.code=c.warehouse_code
  LEFT JOIN inventory_operations op ON op.id=c.operation_id
  WHERE c.status IN ('counting','completed') AND c.business_date BETWEEN ? AND ?`;

const bucketCycle = `SELECT 'cycle-count' AS countKind,c.id AS documentId,c.number AS documentNo,
  c.business_date AS countDate,c.status AS status,
  c.warehouse_code AS warehouseCode,COALESCE(w.name,c.warehouse_code) AS warehouseName,
  s.owner_code AS ownerCode,COALESCE(o.name,'历史未记录') AS ownerName,
  s.product_code AS productCode,s.product_name AS productName,'bucket' AS inventoryLayer,
  SUM(s.pieces) AS bookPackages,SUM(s.pieces*s.piece_weight_grams) AS bookGrams,
  CASE WHEN COUNT(r.pieces)=COUNT(*) THEN SUM(r.pieces) END AS actualPackages,
  CASE WHEN COUNT(r.pieces)=COUNT(*) THEN SUM(r.pieces*s.piece_weight_grams) END AS actualGrams,
  COUNT(*) AS lineCount,
  SUM(IF(r.pieces IS NOT NULL AND r.pieces<>s.pieces,1,0)) AS differenceLineCount,
  op.actor AS confirmedBy,op.created_at AS confirmedAt
  FROM cycle_count_bucket_snapshots s
  JOIN cycle_count_bucket_readings r ON r.cycle_count_id=s.cycle_count_id AND r.owner_code=s.owner_code
    AND r.product_code=s.product_code AND r.batch_key=s.batch_key AND r.grade_key=s.grade_key
    AND r.piece_weight_grams=s.piece_weight_grams
  JOIN cycle_counts c ON c.id=s.cycle_count_id
  JOIN master_owners o ON o.code=s.owner_code
  LEFT JOIN master_warehouses w ON w.code=c.warehouse_code
  LEFT JOIN inventory_operations op ON op.id=c.operation_id
  WHERE c.status IN ('counting','completed') AND c.business_date BETWEEN ? AND ?
  GROUP BY c.id,c.number,c.business_date,c.status,c.warehouse_code,w.name,s.owner_code,o.name,
    s.product_code,s.product_name,op.actor,op.created_at`;

function sourceSql(layered: boolean): { sql: string; dateValues: string[] } {
  const branches = [aggregateStocktake, discoveryStocktake, aggregateCycle];
  if (layered) branches.push(bucketStocktake, bucketCycle);
  return {
    sql: branches.join(' UNION ALL '),
    dateValues: branches.flatMap(() => ['', '']),
  };
}

function querySql(query: ReportCountVarianceQuery, layered: boolean) {
  const { sql, dateValues } = sourceSql(layered),
    values: (string | number)[] = [];
  const fromDay = query.fromDay,
    toDay = query.toDay;
  for (let index = 0; index < dateValues.length; index += 2) {
    dateValues[index] = fromDay;
    dateValues[index + 1] = toDay;
  }
  values.push(...dateValues);
  const where: string[] = [];
  if (query.owner?.length) {
    where.push(`x.ownerCode IN (${query.owner.map(() => '?').join(',')})`);
    values.push(...query.owner);
  } else where.push('x.ownerCode IN (SELECT code FROM master_owners WHERE active=1)');
  if (query.warehouse) {
    where.push("(x.warehouseCode LIKE ? ESCAPE '!' OR x.warehouseName LIKE ? ESCAPE '!')");
    const like = contains(query.warehouse);
    values.push(like, like);
  }
  if (query.product) {
    where.push("(x.productCode LIKE ? ESCAPE '!' OR x.productName LIKE ? ESCAPE '!')");
    const like = contains(query.product);
    values.push(like, like);
  }
  return {
    sql: `SELECT * FROM (${sql}) x WHERE ${where.join(' AND ')}`,
    values,
  };
}

function contains(value: string): string {
  return `%${value.replace(/[!%_]/g, '!$&')}%`;
}

function normalize(row: SourceRow): NormalizedRow {
  const actualPackages = row.actualPackages == null ? null : Number(row.actualPackages),
    actualGrams = row.actualGrams == null ? null : Number(row.actualGrams),
    bookPackages = Number(row.bookPackages ?? 0),
    bookGrams = Number(row.bookGrams ?? 0),
    differencePackages = actualPackages === null ? null : actualPackages - bookPackages,
    differenceGrams = actualGrams === null ? null : actualGrams - bookGrams;
  const status = String(row.status) as 'counting' | 'completed';
  // 差异行统一口径：包数或吨数任一不同即差异；方向先看吨，吨为 0 再看包数。
  const direction =
    differenceGrams === null || differencePackages === null
      ? null
      : differenceGrams !== 0
        ? differenceGrams > 0
          ? 'surplus'
          : 'shortage'
        : differencePackages !== 0
          ? differencePackages > 0
            ? 'surplus'
            : 'shortage'
          : null;
  const reasons = actualPackages === null ? ['尚未录入实盘数，不计入差异行'] : [];
  return {
    id: JSON.stringify([
      String(row.countKind),
      String(row.documentId),
      String(row.ownerCode),
      String(row.productCode),
      String(row.inventoryLayer),
    ]),
    countKind: row.countKind === 'cycle-count' ? 'cycle-count' : 'stocktake',
    countKindLabel: row.countKind === 'cycle-count' ? '循环盘点' : '全盘',
    documentId: String(row.documentId),
    documentNo: String(row.documentNo),
    countDate: String(row.countDate).slice(0, 10),
    warehouseCode: String(row.warehouseCode),
    warehouseName: String(row.warehouseName),
    ownerCode: row.ownerCode == null ? null : String(row.ownerCode),
    ownerName: row.ownerName == null ? null : String(row.ownerName),
    productCode: String(row.productCode),
    productName: String(row.productName),
    // P18：读模型层按商品编码从 master_products.model 回填，此处先占位。
    productModel: '',
    inventoryLayer: row.inventoryLayer === 'bucket' ? 'bucket' : 'aggregate',
    inventoryLayerLabel: inventoryLayerLabel(row.inventoryLayer as string | null | undefined),
    bookPackages,
    bookGrams,
    actualPackages,
    actualGrams,
    differencePackages,
    differenceGrams,
    direction,
    // 独立审查 01 / P20 Wave 6：四态表达——未盘（未录实盘）、相符（已录且包吨均相等）、盘盈、盘亏。
    // direction/checkState/原因/差异行/准确率口径保持不变。
    directionLabel:
      actualPackages === null
        ? '未盘'
        : direction === 'surplus'
          ? '盘盈'
          : direction === 'shortage'
            ? '盘亏'
            : '相符',
    status,
    statusLabel: status === 'completed' ? '已确认' : '待复核',
    confirmedBy: row.confirmedBy == null ? null : String(row.confirmedBy),
    confirmedAt: row.confirmedAt == null ? null : isoDate(row.confirmedAt),
    checkState: actualPackages === null ? '不可验证' : '可验证',
    reasons,
    lineCount: Number(row.lineCount ?? 1),
    differenceLineCount: Number(row.differenceLineCount ?? 0),
  };
}

function totalsOf(rows: NormalizedRow[]): ReportCountVarianceTotals {
  const totalLines = rows.reduce((sum, row) => sum + row.lineCount, 0),
    differenceLines = rows.reduce((sum, row) => sum + row.differenceLineCount, 0),
    unreadLines = rows.reduce((sum, row) => sum + (row.actualPackages === null ? row.lineCount : 0), 0),
    documents = new Set(rows.filter((row) => row.status === 'counting').map((row) => row.documentId)),
    surplus = rows.filter((row) => row.direction === 'surplus'),
    shortage = rows.filter((row) => row.direction === 'shortage'),
    sum = (items: NormalizedRow[], key: 'differencePackages' | 'differenceGrams') =>
      items.reduce((total, row) => total + (row[key] ?? 0), 0),
    accuracy = totalLines === 0 ? null : 1 - differenceLines / totalLines;
  return reportCountVarianceTotalsSchema.parse({
    differencePackages: unreadLines > 0 ? null : sum([...surplus, ...shortage], 'differencePackages'),
    differenceGrams: unreadLines > 0 ? null : sum([...surplus, ...shortage], 'differenceGrams'),
    surplusPackages: sum(surplus, 'differencePackages'),
    surplusGrams: sum(surplus, 'differenceGrams'),
    shortagePackages: sum(shortage, 'differencePackages'),
    shortageGrams: sum(shortage, 'differenceGrams'),
    totalLines,
    differenceLines,
    unreadLines,
    unconfirmedDocuments: documents.size,
    accuracy,
  });
}

function summaryOf(totals: ReportCountVarianceTotals) {
  const accuracyReason =
    totals.totalLines === 0 ? '当前筛选范围没有盘点行，准确率不显示为 0% 或 100%' : undefined;
  return summary(
    [
      kpi('differencePackages', '差异包数', totals.differencePackages, 'packages',
        totals.unreadLines > 0 ? '存在未盘行，差异合计不补 0' : undefined),
      kpi('differenceGrams', '差异吨数', totals.differenceGrams, 'grams',
        totals.unreadLines > 0 ? '存在未盘行，差异合计不补 0' : undefined),
      kpi(
        'differenceLines',
        '有差异行',
        totals.differenceLines,
        'count',
        undefined,
        totals.accuracy === null
          ? `${totals.totalLines} 行中 ${totals.differenceLines} 行 · 准确率不可计算`
          : `${totals.totalLines} 行中 ${totals.differenceLines} 行 · 准确率 ${(totals.accuracy * 100).toFixed(1)}%`,
      ),
      kpi('unconfirmedDocuments', '未确认盘点单', totals.unconfirmedDocuments, 'documents'),
    ],
    {
      accuracy: {
        value: totals.accuracy,
        totalLines: totals.totalLines,
        differenceLines: totals.differenceLines,
        ...(accuracyReason ? { reason: accuracyReason } : {}),
      },
    },
  );
}

export function countVarianceReader(query: ReportCountVarianceQuery) {
  if (query.toDay > shanghaiToday())
    throw new AppError('REPORT_FUTURE', '不能将未来日期视为已入账区间，请选择今天或更早的截止日', 422);
  return async (db: Database, batch?: { page: number; size: number }) => {
    await resolveOwnerScope(db, query.owner);
    if (!(await p3_0eReady(db)))
      throw new AppError('SCHEMA_NOT_MIGRATED', '当前系统版本暂不支持查看循环盘点差异报表，请联系系统维护人员。', 409);
    const layered = await stocktakeLayersReady(db);
    const snapshot = await reportSnapshot(db, {});
    const source = querySql(query, layered);
    const normalizedRows = (await db.all(source.sql, source.values)).map(normalize);
    const models = await loadProductModels(
      db,
      normalizedRows.map((row) => row.productCode),
    );
    const rows = normalizedRows.map((row) => ({
      ...row,
      productModel: models.get(row.productCode) ?? '',
    }));
    const totals = totalsOf(rows);
    const filtered = rows
      .filter(
        (row) =>
          query.scope === 'all' ||
          (row.differencePackages !== null &&
            row.differenceGrams !== null &&
            (row.differencePackages !== 0 || row.differenceGrams !== 0)),
      )
      .filter((row) => query.direction === 'all' || row.direction === query.direction);
    const sign = query.sortDirection === 'asc' ? 1 : -1;
    const key = query.sortBy;
    const sorted = [...filtered].sort(
      (left, right) =>
        sign *
        (String(left[key as keyof NormalizedRow] ?? '').localeCompare(String(right[key as keyof NormalizedRow] ?? '')) ||
          left.documentNo.localeCompare(right.documentNo) ||
          left.ownerCode!.localeCompare(right.ownerCode!) ||
          left.productCode.localeCompare(right.productCode)),
    );
    const reportRows = sorted.map((row) =>
      reportCountVarianceRowSchema.parse(
        Object.fromEntries(
          Object.keys(reportCountVarianceRowSchema.shape).map((key) => [key, row[key as keyof NormalizedRow]]),
        ),
      ),
    );
    const page = batch?.page ?? query.page,
      pageSize = batch?.size ?? query.pageSize;
    // N11（P20）：差异方向（direction=all|surplus|shortage）与表头排序（sortBy+sortDirection）
    // 始终分离；pageResult 只消费 page/pageSize，这里的 direction 仅满足 PageQuery 类型，不参与筛选/排序。
    const pageData = pageResult(
      reportRows.slice((page - 1) * pageSize, page * pageSize) as unknown as Record<string, unknown>[],
      reportRows.length,
      { ...query, page, pageSize, direction: query.sortDirection },
    );
    const items = reportRows.slice((page - 1) * pageSize, page * pageSize);
    const meta = metaBlock({
      kind: 'report-count-variance',
      query: { ...query, basis: 'posted' },
      snapshot,
      timeStatus: '库存盘点取盘点开始时的库存日期（上海自然日）；循环盘点取业务日期',
      rowCount: rows.length,
    });
    const warehouses = new Map<string, { value: string; label: string; count: number }>();
    for (const row of rows) {
      const item = warehouses.get(row.warehouseCode) ?? {
        value: row.warehouseCode,
        label: row.warehouseName,
        count: 0,
      };
      item.count++;
      warehouses.set(row.warehouseCode, item);
    }
    const summaryData = summaryOf(totals);
    const related = relatedFor('report-count-variance', query);
    const view = {
      basis: 'posted' as const,
      inventoryBasis: 'posted' as const,
      watermarks: snapshot.watermarks,
      balanceMode: 'posted' as const,
    };
    const viewToken = hash(JSON.stringify([query, meta, reportRows, totals, summaryData]));
    rememberReportSnapshot(viewToken, query, snapshot, {
      kind: 'report-count-variance',
      rows: reportRows as unknown as Record<string, unknown>[],
      view,
    });
    return {
      ...pageData,
      items,
      totals,
      chart: { kind: 'none' as const },
      facets: { warehouses: [...warehouses.values()], movements: [], types: [] },
      meta,
      summary: summaryData,
      related,
      ...view,
      viewToken,
      rowTokens: Object.fromEntries(
        items.map((row) => [row.id, rowToken(row as unknown as Record<string, unknown>)]),
      ),
    };
  };
}
