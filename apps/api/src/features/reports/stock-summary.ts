import {
  reportStockSummarySchema,
  type ReportMonthlyRow,
  type ReportQuery,
  type ReportStockSummaryQuery,
  type ReportStockSummaryRow,
} from '@wms/contracts';
import type { Database } from '../../db/mysql.ts';
import { AppError } from '../../shared/errors.ts';
import { hash } from '../../shared/hash.ts';
import { pageResult } from '../web-lists/query.ts';
import { resolveOwnerScope } from '../master-data/owner-filter.ts';
import { buildProjection, type BuildProjectionOptions } from './projection.ts';
import { monthlyChart } from './monthly-chart.ts';
import { postedView } from './restated.ts';
import { reportSnapshot, rememberReportSnapshot, reportQueryFingerprint } from './snapshot.ts';
import { shanghaiToday } from './derived-common.ts';
import {
  applyDocumentCounts,
  groupRows,
  hasStockMovement,
  postedDocumentEvents,
  productRows,
  sortSummaryRows,
  summaryTotals,
  type DocumentEvent,
} from './summary-rows.ts';
import { loadProductModels } from './product-models.ts';
import { buildSummaryRestatement, restatedSummaryRows } from './summary-restated.ts';
import { kpi, metaBlock, relatedFor, summary } from './envelope.ts';
import type { DatedEvent } from './restated-events.ts';
import type { Cell } from './types.ts';

function projectionQuery(query: ReportStockSummaryQuery): ReportQuery {
  return {
    basis: query.basis,
    asOf: query.asOf,
    source: query.source,
    scope: query.scope,
    fromDay: query.fromDay,
    toDay: query.toDay,
    warehouse: query.warehouse,
    product: query.product,
    warehouseCodes: query.warehouseCodes,
    productCode: query.productCode,
    owner: query.owner,
    movements: query.movements,
    types: query.types,
    movement: 'all',
    page: query.page,
    pageSize: query.pageSize,
    sortBy: (['postedAt', 'period', 'productCode', 'warehouseCode'] as const).includes(
      query.sortBy as 'postedAt' | 'period' | 'productCode' | 'warehouseCode',
    )
      ? (query.sortBy as 'postedAt' | 'period' | 'productCode' | 'warehouseCode')
      : 'warehouseCode',
    direction: 'asc',
  };
}

function validateDates(query: ReportStockSummaryQuery): void {
  if (query.toDay > shanghaiToday())
    throw new AppError('REPORT_FUTURE', '不能将未来日期视为已入账区间，请选择今天或更早的截止日', 422);
}

function facetsOf(rows: ReportStockSummaryRow[]) {
  const warehouses = new Map<string, { value: string; label: string; products: Set<string> }>();
  for (const row of rows) {
    const item = warehouses.get(row.warehouseCode) ?? {
      value: row.warehouseCode,
      label: row.warehouseName,
      products: new Set<string>(),
    };
    item.products.add(row.productCode);
    warehouses.set(row.warehouseCode, item);
  }
  return {
    warehouses: [...warehouses.values()].map(({ value, label, products }) => ({
      value,
      label,
      count: products.size,
    })),
    movements: [],
    types: [],
  };
}

function summaryOf(totals: ReturnType<typeof summaryTotals>, movementCounts: MovementCounts) {
  return summary(
    [
      kpi('inboundGrams', '入库（吨）', totals.inboundGrams, 'grams'),
      kpi('outboundGrams', '出库（吨）', totals.outboundGrams, 'grams'),
      kpi('netGrams', '净入库（吨）', totals.inboundGrams - totals.outboundGrams, 'grams'),
      kpi(
        'closingGrams',
        '期末（吨）',
        totals.closingGrams,
        'grams',
        totals.closingGrams === null ? '期初/期末边界证据不足，不补 0' : undefined,
      ),
      kpi(
        'differenceGrams',
        '对账差额（吨）',
        totals.differenceGrams,
        'grams',
        totals.differenceGrams === null ? '期初/期末边界证据不足，差额不补 0' : undefined,
      ),
    ],
    { reconciliation: totals, movementCounts },
  );
}

interface MovementCounts {
  total: number;
  moved: number;
  unmoved: number;
}

/** trendMonths：以 toDay 所在月为结束月的最近 N 个自然月，起日为第一日。 */
function trendRangeOf(toDay: string, months: number): { fromDay: string; toDay: string } {
  const [year, month] = toDay.split('-').map(Number);
  const start = new Date(Date.UTC(year!, month! - 1, 1));
  start.setUTCMonth(start.getUTCMonth() - (months - 1));
  return { fromDay: start.toISOString().slice(0, 10), toDay };
}

const chartSeries = [
  { key: 'inboundGrams', label: '入库（吨）', type: 'bar' as const },
  { key: 'outboundGrams', label: '出库（吨）', type: 'bar' as const },
  { key: 'netGrams', label: '净入库（吨）', type: 'line' as const },
];

function documentEvents(query: ReportStockSummaryQuery, cells: Cell[], events?: DatedEvent[]): DocumentEvent[] {
  if (query.basis !== 'restated' || !events) return postedDocumentEvents(cells);
  return events
    .filter((event) => event.reportingDate !== null)
    .map((event) => ({
      ownerCode: event.ownerCode,
      warehouseCode: event.warehouseCode,
      productCode: event.productCode,
      day: event.reportingDate!.slice(0, 10),
      month: event.reportingDate!.slice(0, 7),
      family: event.family,
      reverse: event.reverse,
      documentId: event.documentId,
      orderNo: event.orderNo,
      operationId: event.operationId,
      id: event.id,
    }));
}

interface SummaryModel {
  rows: ReportStockSummaryRow[];
  response: Record<string, unknown>;
  viewToken: string;
}

async function buildModel(
  db: Database,
  query: ReportStockSummaryQuery,
  exportViewToken?: string,
): Promise<SummaryModel> {
  const options: BuildProjectionOptions = {
    captureEvents: true,
    byOwner: true,
    countDocuments: false,
    snapshot: await reportSnapshot(db, query, exportViewToken),
  };
  const projection = await buildProjection(db, projectionQuery(query), options);
  const postedProduct = productRows(projection);
  const restatement =
    query.basis === 'restated'
      ? await buildSummaryRestatement(db, projectionQuery(query), projection)
      : undefined;
  const product = restatement
    ? restatedSummaryRows(postedProduct, restatement.events, query, restatement.view.restatedBalance)
    : postedProduct;
  const grouped = groupRows(product, query.groupBy);
  applyDocumentCounts(
    grouped,
    documentEvents(query, [...projection.cells.values()], restatement?.events),
    query.groupBy,
    query,
  );
  const models = await loadProductModels(
    db,
    grouped.map((row) => row.productCode),
  );
  const modeled = grouped.map((row) => ({
    ...row,
    productModel: row.productCode === '' ? '' : (models.get(row.productCode) ?? ''),
  }));
  // movementCounts 对同一基础过滤全量计数（跨分页、未应用 activity/排序）。
  const movedRows = modeled.filter((row) => hasStockMovement(row));
  const movementCounts: MovementCounts = {
    total: modeled.length,
    moved: movedRows.length,
    unmoved: modeled.length - movedRows.length,
  };
  const filtered =
    query.activity === 'moved'
      ? movedRows
      : query.activity === 'unmoved'
        ? modeled.filter((row) => !hasStockMovement(row))
        : modeled;
  const sorted = sortSummaryRows(filtered, query);
  const totals = summaryTotals([...projection.cells.values()]);
  const view = restatement?.view ?? postedView(projection);
  const trendRange = query.trendMonths === undefined ? undefined : trendRangeOf(query.toDay, query.trendMonths);
  let chartBase: ReturnType<typeof monthlyChart>;
  if (trendRange && trendRange.fromDay !== query.fromDay) {
    // 图表趋势区间与表格期间解耦：复用同一快照，单独投影 trendMonths 个自然月；
    // items/summary/totals 仍按 fromDay/toDay。
    const chartQuery: ReportStockSummaryQuery = { ...query, fromDay: trendRange.fromDay, toDay: trendRange.toDay };
    const chartProjection = await buildProjection(db, projectionQuery(chartQuery), {
      captureEvents: true,
      byOwner: true,
      countDocuments: false,
      snapshot: projection.snapshot,
    });
    if (query.basis === 'restated') {
      const chartRestatement = await buildSummaryRestatement(db, projectionQuery(chartQuery), chartProjection);
      const chartRows = restatedSummaryRows(
        productRows(chartProjection),
        chartRestatement.events,
        chartQuery,
        chartRestatement.view.restatedBalance,
      );
      chartBase = monthlyChart(chartProjection, {
        events: chartRestatement.events,
        monthly: chartRows as unknown as ReportMonthlyRow[],
      });
    } else chartBase = monthlyChart(chartProjection);
  } else {
    chartBase = monthlyChart(
      projection,
      restatement ? { events: restatement.events, monthly: product as unknown as ReportMonthlyRow[] } : undefined,
    );
  }
  const chart = {
    ...chartBase,
    ...(trendRange ? { range: trendRange } : {}),
    kind: 'stock-summary' as const,
    series: chartSeries,
  };
  const meta = metaBlock({
    kind: 'report-stock-summary',
    query,
    snapshot: projection.snapshot,
    timeStatus: projection.metadata.timeStatus,
    rowCount: sorted.length,
    groupBy: query.groupBy,
  });
  const summaryData = summaryOf(totals, movementCounts);
  const related = relatedFor('report-stock-summary', query);
  const viewToken = hash(
    JSON.stringify([
      reportQueryFingerprint(query, projection.snapshot),
      projection.digest,
      view,
      sorted,
      chart,
      summaryData,
      meta,
    ]),
  );
  rememberReportSnapshot(viewToken, query, projection.snapshot, {
    kind: 'report-stock-summary',
    rows: sorted as unknown as Record<string, unknown>[],
    report: projection.metadata,
    view,
  });
  return {
    rows: reportStockSummarySchema.shape.items.parse(sorted),
    response: {
      totals,
      chart,
      facets: facetsOf(sorted),
      report: projection.metadata,
      ...view,
      meta,
      summary: summaryData,
      related,
    },
    viewToken,
  };
}

export function stockSummaryReader(query: ReportStockSummaryQuery, exportViewToken?: string) {
  validateDates(query);
  let model: SummaryModel | undefined;
  return async (db: Database, batch?: { page: number; size: number }) => {
    await resolveOwnerScope(db, query.owner);
    model ??= await buildModel(db, query, exportViewToken);
    const page = batch?.page ?? query.page,
      pageSize = batch?.size ?? query.pageSize,
      pageData = pageResult(
        model.rows.slice((page - 1) * pageSize, page * pageSize),
        model.rows.length,
        { ...query, page, pageSize, direction: query.direction },
      );
    return { ...pageData, ...model.response, viewToken: model.viewToken };
  };
}
