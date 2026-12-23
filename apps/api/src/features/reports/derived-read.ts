import type { ReportAgingQuery, ReportAgingRow, ReportTurnoverQuery, ReportTurnoverRow } from '@wms/contracts';
import type { Database } from '../../db/mysql.ts';
import { AppError } from '../../shared/errors.ts';
import { hash } from '../../shared/hash.ts';
import { pageResult } from '../web-lists/query.ts';
import { buildProjection } from './projection.ts';
import { snapshotPeriod, derivedMeta, periodCounts } from './derived-common.ts';
import { derivedRows } from './derived-rows.ts';
import { agingTotals, turnoverTotals } from './derived-totals.ts';
import { reportSnapshot, rememberReportSnapshot, reportQueryFingerprint } from './snapshot.ts';
import { buildRestatement, postedView, type Restatement } from './restated.ts';
import { agingChart, turnoverChart } from './derived-chart.ts';
import { warehouseFacets } from './facets.ts';
import { matchesBand } from './aging-band.ts';
import { bandProjection } from './band-projection.ts';
import { resolveOwnerScope } from '../master-data/owner-filter.ts';
import { kpi, metaBlock, relatedFor, summary } from './envelope.ts';
import type { ReportAgingChart, ReportSummary, ReportTurnoverChart } from '@wms/contracts';
import { loadProductModels } from './product-models.ts';
import {
  agingQuickCounts,
  matchesAgingQuick,
  matchesTurnoverCategory,
  turnoverCategoryCounts,
  turnoverCategoryOf,
  type AgingQuickCounts,
  type TurnoverCategoryCounts,
} from './derived-filters.ts';

type DerivedQuery = ReportTurnoverQuery | ReportAgingQuery;
type DerivedRow = ReportTurnoverRow | ReportAgingRow;

function projectionQuery(query: DerivedQuery) {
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
    movement: 'all' as const,
    page: query.page,
    pageSize: query.pageSize,
    sortBy: 'postedAt' as const,
    direction: 'asc' as const,
  };
}

function sortRows(rows: DerivedRow[], query: DerivedQuery): DerivedRow[] {
  const factor = query.direction === 'asc' ? 1 : -1;
  const tie = (a: DerivedRow, b: DerivedRow) =>
    factor * (a.warehouseCode.localeCompare(b.warehouseCode) || a.productCode.localeCompare(b.productCode));
  const key = query.sortBy;
  if (key === 'risk') {
    return [...rows].sort((a, b) => {
      const left = a as ReportTurnoverRow,
        right = b as ReportTurnoverRow;
      const rank = (row: ReportTurnoverRow) => {
        const category = turnoverCategoryOf(row);
        return category === 'noOutbound' ? 0 : category === 'calculable' ? 1 : 2;
      };
      const leftRank = rank(left),
        rightRank = rank(right);
      // desc（默认风险优先）：noOutbound → calculable → empty；asc 反向。
      if (leftRank !== rightRank) return -factor * (leftRank - rightRank);
      const leftCategory = turnoverCategoryOf(left);
      if (leftCategory === 'noOutbound' && left.averageInventory !== null && right.averageInventory !== null) {
        const difference = Number(left.averageInventory) - Number(right.averageInventory);
        if (difference !== 0) return factor * difference;
      } else if (leftCategory === 'calculable' && left.turnoverDays !== null && right.turnoverDays !== null) {
        const difference = Number(left.turnoverDays) - Number(right.turnoverDays);
        if (difference !== 0) return factor * difference;
      }
      return tie(a, b);
    });
  }
  if (key === 'turnoverDays' || key === 'averageInventory' || key === 'netOutboundGrams') {
    const value = (row: DerivedRow): number | null => {
      const turnover = row as ReportTurnoverRow;
      const raw =
        key === 'turnoverDays'
          ? turnover.turnoverDays
          : key === 'averageInventory'
            ? turnover.averageInventory
            : turnover.netOutboundGrams;
      return raw === null ? null : Number(raw);
    };
    return [...rows].sort((a, b) => {
      const left = value(a),
        right = value(b);
      if (left === null || right === null) {
        if (left === right) return tie(a, b);
        // 未知值恒定排在已知值之后。
        return left === null ? 1 : -1;
      }
      if (left !== right) return factor * (left - right);
      return tie(a, b);
    });
  }
  return [...rows].sort((a, b) => {
    const left = (a as unknown as Record<string, unknown>)[key],
      right = (b as unknown as Record<string, unknown>)[key];
    return factor * String(left).localeCompare(String(right)) || tie(a, b);
  });
}

function reportMeta(
  kind: 'report-turnover' | 'report-aging',
  query: DerivedQuery,
  rows: DerivedRow[],
  projection: Awaited<ReturnType<typeof buildProjection>>,
) {
  const period = snapshotPeriod(query, projection),
    countToDay = period.throughDay,
    counts = periodCounts(
      [...projection.cells.values()].flatMap((cell) => cell.events ?? []),
      query.fromDay,
      countToDay,
    ),
    completeDays = rows.length
      ? Math.min(...rows.map((row) => ('completeDays' in row ? row.completeDays : period.days.length)))
      : 0;
  return derivedMeta(projection, {
    fromDay: query.fromDay,
    toDay: query.toDay,
    countFromDay: query.fromDay,
    countToDay,
    days: period.days.length,
    completeDays,
    incomplete: period.incomplete,
    formula:
      kind === 'report-turnover'
      ? '周转率 = 有效出库量 ÷ 平均库存；周转天数 = 统计天数 ÷ 周转率；平均库存 = 每日库存之和 ÷ 统计天数'
      : '按吨数先进先出；库龄分为 0–30 天、31–90 天、91–180 天、181–365 天、365 天以上；不能确定库龄的余额单独列示',
    adjustmentCount: counts.adjustmentCount,
    stocktakeCount: counts.stocktakeCount,
  });
}

function validateDates(kind: 'report-turnover' | 'report-aging', query: DerivedQuery): void {
  const today = new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 10),
    cutoff = kind === 'report-aging' ? (query as ReportAgingQuery).cutoffDay : query.toDay;
  if (query.toDay > today || cutoff > today)
    throw new AppError('REPORT_FUTURE', '不能将未来日期视为已入账区间，请选择今天或更早的截止日', 422);
}

export function derivedReportReader(
  kind: 'report-turnover' | 'report-aging',
  query: DerivedQuery,
  exportViewToken?: string,
) {
  validateDates(kind, query);
  let projection: Awaited<ReturnType<typeof buildProjection>> | undefined, baseRows: DerivedRow[] | undefined;
  let restatement: Restatement | undefined;
  let chart: ReturnType<typeof turnoverChart> | ReturnType<typeof agingChart> | undefined;
  let facets: ReturnType<typeof warehouseFacets> | undefined;
  return async (db: Database, batch?: { page: number; size: number }) => {
    await resolveOwnerScope(db, query.owner);
    projection ??= await buildProjection(db, projectionQuery(query), {
      captureEvents: true,
      turnoverOnly: kind === 'report-turnover',
      snapshot: await reportSnapshot(db, query, exportViewToken),
    });
    if (query.basis === 'restated') restatement ??= await buildRestatement(db, projectionQuery(query), projection);
    if (!baseRows) {
      let computed: DerivedRow[] = derivedRows(
        kind,
        query,
        [...projection.cells.values()],
        projection,
        restatement?.events,
      );
      const models = await loadProductModels(
        db,
        computed.map((row) => row.productCode),
      );
      computed = computed.map((row) => ({ ...row, productModel: models.get(row.productCode) ?? '' }));
      if (kind === 'report-aging')
        computed = computed.filter((row) => matchesBand(row as ReportAgingRow, (query as ReportAgingQuery).band));
      baseRows = computed;
    }
    if (!facets) {
      const broadQuery = { ...query, warehouseCodes: undefined };
      const broad = query.warehouseCodes
        ? await buildProjection(db, projectionQuery(broadQuery), {
            captureEvents: true,
            snapshot: projection.snapshot,
            turnoverOnly: kind === 'report-turnover',
          })
        : projection;
      const allRows =
        !query.warehouseCodes && !restatement
          ? baseRows
          : derivedRows(kind, broadQuery, [...broad.cells.values()], broad);
      facets = warehouseFacets(
        kind === 'report-aging'
          ? (allRows as ReportAgingRow[]).filter((row) => matchesBand(row, (query as ReportAgingQuery).band))
          : allRows,
      );
    }
    // 快筛/分类计数基于同一基础过滤（含 band/已选维度/owner），未应用 quick/category。
    const categoryCounts: TurnoverCategoryCounts | undefined =
      kind === 'report-turnover' ? turnoverCategoryCounts(baseRows as ReportTurnoverRow[]) : undefined;
    const quickCounts: AgingQuickCounts | undefined =
      kind === 'report-aging' ? agingQuickCounts(baseRows as ReportAgingRow[]) : undefined;
    const rows: DerivedRow[] =
      kind === 'report-turnover'
        ? (baseRows as ReportTurnoverRow[]).filter((row) =>
            matchesTurnoverCategory(row, (query as ReportTurnoverQuery).category),
          )
        : (baseRows as ReportAgingRow[]).filter((row) =>
            matchesAgingQuick(row, (query as ReportAgingQuery).quick),
          );
    chart ??=
      kind === 'report-turnover'
        ? turnoverChart({
            query: query as ReportTurnoverQuery,
            projection,
            rows: rows as ReportTurnoverRow[],
            restated: restatement?.events,
          })
        : agingChart(rows as ReportAgingRow[]);
    const scoped =
      kind === 'report-aging' && (query as ReportAgingQuery).band
        ? bandProjection(projection, rows as ReportAgingRow[])
        : projection;
    const sortedRows = sortRows(rows, query);
    const result = {
      ...(await derivedResult(kind, query, sortedRows, scoped, batch)),
      chart,
      facets,
      meta: metaBlock({
        kind,
        query,
        snapshot: projection.snapshot,
        timeStatus: projection.metadata.timeStatus,
        rowCount: sortedRows.length,
      }),
      summary:
        kind === 'report-turnover'
          ? turnoverSummary(chart as ReportTurnoverChart, categoryCounts!)
          : agingSummary(chart as ReportAgingChart, quickCounts!),
      related: relatedFor(kind, query),
    };
    const view =
      restatement && scoped !== projection
        ? (await buildRestatement(db, projectionQuery(query), scoped)).view
        : (restatement?.view ?? postedView(projection));
    const viewToken = hash(JSON.stringify([result, view, restatement?.digest, projection.snapshot.database]));
    if (!batch)
      rememberReportSnapshot(viewToken, query, projection.snapshot, {
        kind,
        rows: sortedRows,
        report: result.report,
        view,
      });
    return { ...result, ...view, viewToken };
  };
}

async function derivedResult(
  kind: 'report-turnover' | 'report-aging',
  query: DerivedQuery,
  rows: DerivedRow[],
  projection: Awaited<ReturnType<typeof buildProjection>>,
  batch?: { page: number; size: number },
) {
  const page = batch?.page ?? query.page,
    pageSize = batch?.size ?? query.pageSize,
    pageData = pageResult(rows.slice((page - 1) * pageSize, page * pageSize), rows.length, {
      ...query,
      page,
      pageSize,
    }),
    totals =
      kind === 'report-turnover' ? turnoverTotals(rows as ReportTurnoverRow[]) : agingTotals(rows as ReportAgingRow[]),
    report = reportMeta(kind, query, rows, projection),
    response = { ...pageData, totals, report };
  return {
    ...response,
    viewToken: hash(JSON.stringify([reportQueryFingerprint(query, projection.snapshot), projection.digest, response])),
  };
}

function turnoverSummary(chart: ReportTurnoverChart, categories: TurnoverCategoryCounts): ReportSummary {
  const totals = chart.totals;
  const turns = totals.turns === null ? null : Number(totals.turns);
  const turnoverDays = totals.turnoverDays === null ? null : Number(totals.turnoverDays);
  const averageInventory =
    totals.dailyClosingGramsSum !== null && totals.days > 0 ? totals.dailyClosingGramsSum / totals.days : null;
  return summary(
    [
      kpi('turns', '周转次数', turns, 'times', turns === null ? '净出库或平均库存证据不足，周转次数不适用' : undefined),
      kpi(
        'turnoverDays',
        '周转天数',
        turnoverDays,
        'days',
        turnoverDays === null ? '净出库或平均库存证据不足，周转天数不适用' : undefined,
      ),
      kpi('netOutboundGrams', '净出库（吨）', totals.netOutboundGrams, 'grams'),
      kpi(
        'averageInventoryGrams',
        '平均库存（吨）',
        averageInventory,
        'grams',
        averageInventory === null ? '日终库存或完整日数不足，平均库存不补 0' : undefined,
      ),
    ],
    { categories },
  );
}

function agingSummary(chart: ReportAgingChart, quickCounts: AgingQuickCounts): ReportSummary {
  const buckets = chart.buckets;
  const older = buckets.slice(2);
  const over90 = older.some((value) => value === null)
    ? null
    : older.reduce<number>((sum, value) => sum + value!, 0);
  const closing = chart.closingGrams;
  const coverage =
    closing !== null && chart.unagedGrams !== null && closing > 0 ? 1 - chart.unagedGrams / closing : null;
  return summary(
    [
      kpi(
        'closingGrams',
        '截止库存（吨）',
        closing,
        'grams',
        closing === null ? '截止日余额缺少可靠边界，不补 0' : undefined,
      ),
      kpi(
        'over90Grams',
        '超 90 天（吨）',
        over90,
        'grams',
        over90 === null ? '库龄分段证据不足，超 90 天吨数不补 0' : undefined,
      ),
      kpi(
        'unagedGrams',
        '不可归龄（吨）',
        chart.unagedGrams,
        'grams',
        chart.unagedGrams === null ? '缺少可靠余额，不补 0' : undefined,
      ),
      kpi(
        'coverage',
        '可归龄覆盖率',
        coverage,
        'ratio',
        coverage === null ? '截止库存为零或年龄证据不足，覆盖率不显示为 0% 或 100%' : undefined,
      ),
    ],
    { quickCounts },
  );
}
