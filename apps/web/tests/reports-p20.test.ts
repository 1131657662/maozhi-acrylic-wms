import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  listCellText,
  listFields,
  reportAgingQuerySchema,
  reportCountVarianceQuerySchema,
  reportQuerySchema,
  reportStockSummaryQuerySchema,
  reportTurnoverQuerySchema,
  stockJournalReportQuerySchema,
  type ReportAgingChart,
  type ReportCountVarianceTotals,
  type ReportSummary,
  type ReportTurnoverChart,
} from '@wms/contracts';
import {
  canOpenStock,
  chartDrilldown,
  monthRange,
  reportDrilldown,
  reportLink,
  reportToday,
  rowDrilldown,
} from '../src/features/reports/drilldown';
import {
  detailDirectionParams,
  detailMovementValue,
  effectiveDetailDirections,
  normalizedReportWriteTarget,
  normalizeReportState,
} from '../src/features/reports/report-params';
import { relatedNotices } from '../src/features/reports/related-rules';
import { stockLedgerHref } from '../src/features/reports/stock-ledger-link';
import { turnoverTrendSummary, turnoverTrendUnverifiableText } from '../src/features/reports/report-trend-state';
import { agingCompactDescription, agingReasonSummary } from '../src/features/reports/report-aging-reasons';
import {
  detailQuantityDetail,
  formatCoverageGrams,
  formatInteger,
  formatKgGrams,
  formatOver90Grams,
  formatPercentRatio,
  formatPercentText,
  formatReportDelta,
  formatReportQuantity,
  formatTonnesGrams,
  formatTonnesText,
  formatTurnoverCount,
  formatTurnoverDays,
  kpiGramsWithUnit,
  kpiLinkLabel,
  reportSpecialCellText,
  reportSpecialRecordText,
} from '../src/features/reports/report-kpi-format';
import { agingColumns, ledgerColumns, reportColumns, turnoverColumns, varianceColumns } from '../src/features/reports/columns';
import {
  agingMetricCards,
  detailMetricCards,
  journalMetricCards,
  stockSummaryMetricCards,
  turnoverMetricCards,
  varianceMetricCards,
} from '../src/features/reports/report-kpis';
import { turnoverTooltipText } from '../src/features/reports/chart-options';
import { agingPresentation, turnoverPresentation } from '../src/features/reports/chart-presentations';
import { reportInteractionCopy } from '../src/features/reports/interaction-copy';
import type { ListParams } from '../src/features/web-lists/keys';

function queryOf(url: string): ListParams {
  const search = new URL(url, 'http://localhost').searchParams;
  return Object.fromEntries(search.entries());
}

function monthList(today: string, count: number): string[] {
  const [year, month] = today.slice(0, 7).split('-').map(Number);
  const base = new Date(Date.UTC(year!, month! - 1, 1));
  const result: string[] = [];
  for (let i = count - 1; i >= 0; i -= 1) {
    const item = new Date(base);
    item.setUTCMonth(item.getUTCMonth() - i);
    result.push(item.toISOString().slice(0, 7));
  }
  return result;
}

test('P20 R01 点击月份直接进入该月：12 个月、跨年、非月初/月末均不产生倒置或 422', () => {
  const today = '2026-04-07';
  const months = monthList(today, 12);
  assert.equal(months.length, 12);
  assert.equal(months[0], '2025-05');
  assert.equal(months[11], '2026-04');
  for (const month of months) {
    const range = monthRange(
      { fromDay: '2026-01-01', toDay: '2026-03-31', scope: 'inventory', basis: 'posted' },
      month,
      today,
    );
    assert.ok(range.fromDay && range.toDay, `${month} 应产生有效范围`);
    assert.ok(range.fromDay! <= range.toDay!, `${month} 不应倒置`);
    assert.equal(range.fromDay, `${month}-01`);
    assert.doesNotThrow(() =>
      reportQuerySchema.parse({ ...range, scope: 'inventory', basis: 'posted' }),
    );
  }
  assert.deepEqual(monthRange({}, '2025-12', today), { fromDay: '2025-12-01', toDay: '2025-12-31' });
  assert.deepEqual(monthRange({}, '2026-01', today), { fromDay: '2026-01-01', toDay: '2026-01-31' });
  assert.deepEqual(monthRange({}, '2024-02', today), { fromDay: '2024-02-01', toDay: '2024-02-29' });
  // 当前月截至今天，不生成未来日期；仍不与表格本期求交。
  assert.deepEqual(monthRange({}, '2026-04', today), { fromDay: '2026-04-01', toDay: today });
  assert.deepEqual(monthRange({}, '2026-05', today), {});
  const drill = chartDrilldown(
    'monthly',
    { fromDay: '2026-01-01', toDay: '2026-03-31', scope: 'inventory', basis: 'posted' },
    { name: '2025-12', seriesIndex: 2 },
  );
  const query = queryOf(drill);
  assert.equal(query.fromDay, '2025-12-01');
  assert.equal(query.toDay, '2025-12-31');
  assert.equal(query.movement, 'all');
  assert.equal(query.movement, 'all');
  assert.doesNotThrow(() =>
    reportQuerySchema.parse({ ...query, scope: 'inventory', basis: query.basis ?? 'posted' }),
  );
  const row = rowDrilldown(
    'report-stock-summary',
    { fromDay: '2026-01-01', toDay: '2026-03-31', scope: 'inventory', basis: 'posted' },
    { period: '2025-12', warehouseCode: 'W01', productCode: 'P001' },
  );
  assert.ok(row);
  const rowQuery = queryOf(row!);
  assert.equal(rowQuery.fromDay, '2025-12-01');
  assert.equal(rowQuery.toDay, '2025-12-31');
  assert.equal(rowQuery.warehouseCodes, 'W01');
  assert.equal(rowQuery.productCode, 'P001');
});

test('P20 R02 方向互斥：movements 生效值回显、KPI/链接清除另一方向参数', () => {
  assert.deepEqual(effectiveDetailDirections({ movements: 'inbound', movement: 'outbound' }), ['inbound']);
  assert.deepEqual(effectiveDetailDirections({ movements: '', movement: 'outbound' }), []);
  assert.deepEqual(effectiveDetailDirections({ movement: 'outbound' }), ['outbound']);
  assert.equal(detailMovementValue({ movements: 'inbound', movement: 'outbound' }), 'inbound');
  assert.equal(detailMovementValue({ movements: 'inbound,outbound' }), 'all');
  assert.equal(detailMovementValue({ movements: '' }), 'all');
  assert.equal(detailMovementValue({ movement: 'outbound' }), 'outbound');

  const normalized = normalizeReportState('report-details', {
    fromDay: '2026-01-01',
    toDay: '2026-01-31',
    scope: 'inventory',
    basis: 'posted',
    movements: 'inbound',
    movement: 'outbound',
  });
  assert.equal(normalized.params.movement, undefined);
  assert.equal(normalized.params.movements, 'inbound');
  assert.equal(normalized.patch.movement, '');
  assert.equal(normalized.notices[0]?.code, 'direction-normalized');

  const base: ListParams = {
    fromDay: '2026-01-01',
    toDay: '2026-01-31',
    scope: 'inventory',
    basis: 'posted',
    movement: 'outbound',
    movements: 'outbound',
  };
  const inbound = queryOf(reportLink('/reports/details', base, detailDirectionParams('inbound')));
  assert.equal(inbound.movement, 'inbound');
  assert.equal(inbound.movements, undefined);
  const all = queryOf(reportLink('/reports/details', base, detailDirectionParams('all')));
  assert.equal(all.movement, undefined);
  assert.equal(all.movements, undefined);
  // 明细原有 movement/movements/types 继续有效（仅汇总兼容忽略）。
  const detail = normalizeReportState('report-details', {
    fromDay: '2026-01-01',
    toDay: '2026-01-31',
    scope: 'inventory',
    basis: 'posted',
    movement: 'inbound',
    movements: 'inbound',
    types: 'reversal,correction',
  });
  assert.equal(detail.params.movement, undefined);
  assert.equal(detail.params.movements, 'inbound');
  assert.equal(detail.params.types, 'reversal,correction');
});

test('P20 回归修复：挂载归一化写回仅替换当前历史项（replace）且不改变正常筛选参数口径', () => {
  // 与 report-interactions B7a-3 同构：收发存汇总行下钻明细带 movement=all，归一化 patch 为 {movement:''}。
  const raw: ListParams = {
    basis: 'restated',
    movement: 'all',
    fromDay: '2026-01-01',
    toDay: '2026-01-31',
    product: 'RPT-P',
    warehouseCodes: 'RPT-W1',
    productCode: 'RPT-P1',
    owner: 'DEMO-SUPPLIER',
  };
  const normalized = normalizeReportState('report-details', raw);
  assert.deepEqual(normalized.patch, { movement: '' });
  const search = new URLSearchParams(Object.entries(raw));
  const params: ListParams = {
    page: '1',
    pageSize: '50',
    sortBy: 'postedAt',
    direction: 'desc',
    basis: 'posted',
    fromDay: '2026-01-01',
    toDay: '2026-01-31',
    ...raw,
    scope: 'inventory',
  };
  const target = normalizedReportWriteTarget(params, search, normalized.patch, false);
  assert.ok(target);
  assert.equal(target.get('movement'), null);
  assert.equal(target.get('basis'), 'restated');
  assert.equal(target.get('scope'), 'inventory');
  assert.equal(target.get('page'), '1');
  // URL 未显式带排序：与 useListState.change 一致，不写默认排序。
  assert.equal(target.get('sortBy'), null);
  assert.equal(target.get('direction'), null);
  // 归一化后的 URL 幂等：不再产生 patch（不会循环 replace）。
  assert.deepEqual(normalizeReportState('report-details', Object.fromEntries(target.entries())).patch, {});
  // 正常筛选（URL 显式带排序）时保留 sortBy/direction。
  const sortedSearch = new URLSearchParams({ ...raw, sortBy: 'postedAt', direction: 'desc' } as Record<string, string>);
  const sortedTarget = normalizedReportWriteTarget(
    { ...params, sortBy: 'postedAt', direction: 'desc' },
    sortedSearch,
    normalized.patch,
    false,
  );
  assert.equal(sortedTarget?.get('sortBy'), 'postedAt');
  assert.equal(sortedTarget?.get('direction'), 'desc');
  // 默认视图态归一化不改写 URL（由 hook 的 ignoreConditions 写 correction）；空 patch 不产生目标。
  assert.equal(normalizedReportWriteTarget(params, search, normalized.patch, true), null);
  assert.equal(normalizedReportWriteTarget(params, search, {}, false), null);
});

test('P20 回归修复：useReportState 归一化写回用 replace，正常筛选/翻页/重置仍走 useListState', () => {
  const source = readFileSync(new URL('../src/features/reports/use-report-state.ts', import.meta.url), 'utf8');
  // 非默认态归一化写回：setSearch(target, { replace: true })，不再 raw.change(patch)（push 新历史项）。
  assert.match(source, /setSearch\(target, \{ replace: true \}\)/);
  assert.doesNotMatch(source, /raw\.change\(/);
  // 默认视图态仍只写 correction，不改 URL、不退出默认态。
  assert.match(source, /if \(defaultActive\) \{\s*raw\.ignoreConditions\(normalized\.patch\);/);
  // 对外 state 仍透传 useListState（正常筛选/翻页/重置保持既有 push 历史语义），asOf 视图包装不变。
  assert.match(source, /const base: ListState = \{ \.\.\.raw, params: normalized\.params as ListState\['params'\] \}/);
  assert.match(source, /base\.viewAll = \(\) => raw\.searchFor/);
  assert.match(source, /base\.reset = \(\) => raw\.searchFor/);
});

test('P20 R03/R04/N04 相关分析只使用后端链接；缺失链接按 range-exact 规则提示', () => {
  const relatedWithoutJournal = [{ kind: 'report-stock-summary', label: '查看收发存汇总', params: {} }] as const;
  const relatedWithoutDetails = [{ kind: 'report-stock-summary', label: '查看收发存汇总', params: {} }] as const;
  const withJournal = [
    ...relatedWithoutJournal,
    { kind: 'stock-journal', label: '查看库存流水', params: { types: 'inbound' } },
  ] as const;
  assert.equal(
    relatedNotices('report-details', { movement: 'inbound' }, [...relatedWithoutJournal])[0]?.code,
    'journal-scope-unsupported',
  );
  assert.equal(
    relatedNotices('report-details', { types: 'reversal' }, [...relatedWithoutJournal])[0]?.code,
    'journal-reversal-unsupported',
  );
  assert.equal(
    relatedNotices('report-details', { movement: 'inbound', types: 'inbound,reversal' }, [...relatedWithoutJournal])[0]
      ?.code,
    'journal-scope-unsupported',
  );
  assert.deepEqual(
    relatedNotices('report-details', { movement: 'inbound', types: 'inbound,reversal' }, [...withJournal]),
    [],
  );
  assert.equal(
    relatedNotices('stock-journal', {}, [...relatedWithoutDetails])[0]?.code,
    'details-scope-unsupported',
  );
  assert.deepEqual(
    relatedNotices('stock-journal', { types: 'correction' }, [
      ...relatedWithoutDetails,
      { kind: 'report-details', label: '查看出入库明细', params: { types: 'correction' } },
    ]),
    [],
  );
  assert.deepEqual(relatedNotices('report-aging', {}, [...relatedWithoutDetails]), []);

  const base: ListParams = {
    fromDay: '2026-01-01',
    toDay: '2026-01-31',
    scope: 'inventory',
    basis: 'posted',
    owner: 'S0001',
    warehouse: 'W01',
    product: 'P1',
    warehouseCodes: 'W01',
    productCode: 'P001',
    movement: 'inbound',
    movements: 'outbound',
    types: 'correction',
    asOf: '2026-02-01T00:00:00+08:00',
    cutoffDay: '2026-01-31',
    band: 'age0To30Grams',
    quick: 'over90',
    groupBy: 'owner',
    activity: 'moved',
    trendMonths: '12',
    category: 'calculable',
    layer: 'bucket',
    sourceNo: 'SRC',
    direction: 'asc',
  };
  const summary = queryOf(reportLink('/reports/stock-summary', base));
  for (const key of ['movement', 'movements', 'types']) assert.equal(summary[key], undefined, key);
  assert.equal(summary.groupBy, 'owner');
  assert.equal(summary.asOf, base.asOf);
  assert.doesNotThrow(() => reportStockSummaryQuerySchema.parse(summary));

  const turnover = queryOf(reportLink('/reports/turnover', base));
  for (const key of [
    'movement',
    'movements',
    'types',
    'cutoffDay',
    'band',
    'quick',
    'groupBy',
    'activity',
    'trendMonths',
    'layer',
    'sourceNo',
  ])
    assert.equal(turnover[key], undefined, key);
  assert.equal(turnover.category, 'calculable');
  assert.equal(turnover.asOf, base.asOf);
  assert.doesNotThrow(() => reportTurnoverQuerySchema.parse(turnover));

  const details = queryOf(reportLink('/reports/details', base));
  for (const key of ['cutoffDay', 'band', 'quick', 'layer', 'sourceNo', 'groupBy', 'activity', 'trendMonths', 'category'])
    assert.equal(details[key], undefined, key);
  assert.equal(details.types, 'correction');
  assert.equal(details.asOf, base.asOf);
  assert.doesNotThrow(() => reportQuerySchema.parse(details));
});

test('P20 R05 明细保留撤销/更正；旧流水 types=reversal 提示并规范化；旧精确条件归一化', () => {
  const detailReversal = normalizeReportState('report-details', {
    fromDay: '2026-01-01',
    toDay: '2026-01-31',
    scope: 'inventory',
    basis: 'posted',
    types: 'reversal',
  });
  assert.equal(detailReversal.params.types, 'reversal');
  assert.equal(detailReversal.notices.length, 0);

  const ledgerReversal = normalizeReportState('stock-journal', {
    fromDay: '2026-01-01',
    toDay: '2026-01-31',
    types: 'reversal',
  });
  assert.equal(ledgerReversal.params.types, undefined);
  assert.equal(ledgerReversal.patch.types, '');
  assert.equal(ledgerReversal.notices[0]?.code, 'ledger-reversal-unsupported');
  assert.equal(
    ledgerReversal.notices[0]?.message,
    '库存流水暂不支持按撤销筛选（历史流水无法准确区分撤销），已忽略该条件',
  );
  assert.doesNotThrow(() => stockJournalReportQuerySchema.parse(ledgerReversal.params));
  const ledgerMixed = normalizeReportState('stock-journal', {
    fromDay: '2026-01-01',
    toDay: '2026-01-31',
    types: 'reversal,correction,inbound',
  });
  assert.equal(ledgerMixed.params.types, 'correction,inbound');
  assert.equal(ledgerMixed.notices[0]?.code, 'ledger-reversal-unsupported');
  const ledgerCorrection = normalizeReportState('stock-journal', {
    fromDay: '2026-01-01',
    toDay: '2026-01-31',
    types: 'correction',
  });
  assert.equal(ledgerCorrection.params.types, 'correction');
  assert.equal(ledgerCorrection.notices.length, 0);

  const legacy = normalizeReportState('stock-journal', {
    fromDay: '2026-01-01',
    toDay: '2026-01-31',
    warehouseCode: 'W01',
    ownerCode: 'S0001',
    productCode: 'P003',
  });
  assert.equal(legacy.params.warehouseCodes, 'W01');
  assert.equal(legacy.params.owner, 'S0001');
  assert.equal(legacy.params.productCode, 'P003');
  assert.equal(legacy.params.warehouseCode, undefined);
  assert.equal(legacy.params.ownerCode, undefined);
  assert.equal(legacy.notices[0]?.code, 'ledger-legacy-normalized');
  assert.doesNotThrow(() => stockJournalReportQuerySchema.parse(legacy.params));

  const href = stockLedgerHref({ warehouse: 'W01', product: 'P003', owner: 'S0001' });
  const hrefQuery = queryOf(href);
  assert.equal(hrefQuery.warehouseCodes, 'W01');
  assert.equal(hrefQuery.productCode, 'P003');
  assert.equal(hrefQuery.owner, 'S0001');
  assert.equal(hrefQuery.warehouse, undefined);
  assert.equal(hrefQuery.product, undefined);
});

test('P20 R06 汇总移除方向/类型筛选并提示；R07 周转三类原因；R08 明细 KPI 单/包/吨', () => {
  const summary = normalizeReportState('report-stock-summary', {
    fromDay: '2026-01-01',
    toDay: '2026-01-31',
    scope: 'inventory',
    basis: 'posted',
    groupBy: 'product',
    activity: 'all',
    trendMonths: '12',
    movement: 'inbound',
    movements: 'outbound',
    types: 'correction',
  });
  assert.equal(summary.notices[0]?.code, 'summary-legacy');
  assert.equal(summary.notices[0]?.message, '收发存汇总不支持按方向/类型筛选，已忽略该条件');
  for (const key of ['movement', 'movements', 'types']) {
    assert.equal(summary.params[key], undefined, key);
    assert.equal(summary.patch[key], '', key);
  }
  assert.equal(summary.params.groupBy, 'product');
  assert.equal(summary.params.activity, 'all');
  assert.equal(summary.params.trendMonths, '12');
  assert.doesNotThrow(() => reportStockSummaryQuerySchema.parse(summary.params));
  const summaryLink = queryOf(
    reportLink('/reports/details', summary.params, detailDirectionParams('all')),
  );
  for (const key of ['movement', 'movements', 'types'])
    assert.equal(summaryLink[key], undefined, key);

  const chart = (value: Partial<ReportTurnoverChart>): ReportTurnoverChart =>
    ({
      kind: 'turnover',
      empty: false,
      emptyReason: null,
      points: [],
      totals: { days: 0, netOutboundGrams: 0, dailyClosingGramsSum: 0, turns: null, turnoverDays: null, reasons: [] },
      reasons: [],
      ...value,
    }) as ReportTurnoverChart;
  const point = (turnoverDays: string | null) => ({
    month: '2026-01',
    fromDay: '2026-01-01',
    toDay: '2026-01-31',
    days: 31,
    netOutboundGrams: 1,
    dailyClosingGramsSum: 1,
    turns: null,
    turnoverDays,
    reasons: [],
  });
  const noData = turnoverTrendSummary(chart({ empty: true, emptyReason: 'no-data', reasons: ['无行'] }));
  assert.equal(noData.state, 'no-data');
  assert.equal(noData.drawable, false);
  assert.match(noData.text, /没有可绘制数据/);
  assert.match(noData.detail, /无行/);
  const insufficient = turnoverTrendSummary(
    chart({ emptyReason: 'insufficient-points', points: [point(null)], reasons: ['当前范围不足 2 个完整月，不绘制趋势'] }),
  );
  assert.equal(insufficient.state, 'insufficient-points');
  assert.match(insufficient.text, /不足 2 个完整月/);
  assert.doesNotMatch(insufficient.detail, /不绘制趋势；/);
  // 紧凑态只直接显示状态结论；重复的状态结论不进入可展开的具体原因。
  assert.deepEqual(insufficient.specificReasons, []);
  const unverifiable = turnoverTrendSummary(
    chart({
      emptyReason: 'unverifiable',
      points: [point(null), point(null)],
      reasons: ['缺少日终库存证据', turnoverTrendUnverifiableText],
    }),
  );
  assert.equal(unverifiable.state, 'unverifiable');
  assert.equal(unverifiable.text, turnoverTrendUnverifiableText);
  assert.match(unverifiable.detail, /缺少日终库存证据/);
  assert.deepEqual(unverifiable.specificReasons, ['缺少日终库存证据']);
  assert.equal(unverifiable.drawable, false);
  const ready = turnoverTrendSummary(
    chart({ points: [point('12.3'), point('15.6')], reasons: [] }),
  );
  assert.equal(ready.drawable, true);
  assert.equal(ready.state, 'ready');

  const summaryData = {
    kpis: [
      { key: 'inboundGrams', value: 1_200_000, unit: 'grams' },
      { key: 'inboundDocuments', value: 2, unit: 'documents' },
      { key: 'inboundPackages', value: 7, unit: 'packages' },
      { key: 'outboundGrams', value: null, unit: 'grams' },
      { key: 'outboundDocuments', value: null, unit: 'documents' },
      { key: 'outboundPackages', value: null, unit: 'packages' },
      { key: 'netGrams', value: null, unit: 'grams' },
      { key: 'differenceGrams', value: null, unit: 'grams', reason: '证据不足' },
    ],
  } as unknown as ReportSummary;
  const cards = detailMetricCards(summaryData, { inbound: '/i', outbound: '/o', all: '/a' });
  assert.equal(cards[0]?.value, '1.2000 吨');
  assert.equal(cards[0]?.detail, '2 单 · 7 包');
  assert.equal(cards[1]?.value, '—');
  assert.equal(cards[1]?.detail, '— 单 · — 包');
  assert.match(cards[0]?.ariaLabel ?? '', /入库吨数/);
  assert.match(cards[0]?.ariaLabel ?? '', /1\.2000 吨/);
  assert.match(cards[0]?.ariaLabel ?? '', /查看入库明细/);
  assert.equal(kpiGramsWithUnit(null), '—');
  assert.equal(detailQuantityDetail(null, null), '— 单 · — 包');
  assert.equal(kpiLinkLabel('入库吨数', '1.2000 吨', '查看入库明细'), '入库吨数 1.2000 吨，查看入库明细');
});

test('P20 R09 库龄原因首屏一行 + 完整列表；R10 规格唯一展示列；N11 排序与差异方向分离', () => {
  const reasons = agingReasonSummary({
    reasons: ['缺少批次证据', '部分商品不可验证', '缺少批次证据'],
    closingGrams: 1,
    unagedGrams: 0,
  });
  assert.equal(reasons.hasReasons, true);
  assert.equal(reasons.keyReason, '缺少批次证据');
  assert.deepEqual(reasons.reasons, ['缺少批次证据', '部分商品不可验证']);
  assert.equal(agingCompactDescription('不可验证', reasons), '不可验证；缺少批次证据');

  for (const kind of ['report-details', 'report-stock-summary', 'report-aging', 'report-turnover'] as const)
    assert.equal(listFields[kind].find((field) => field.key === 'productModel')?.label, '规格');
  const productModelColumn = (columns: ReturnType<typeof reportColumns>) =>
    columns.find((column) => column.dataIndex === 'productModel');
  assert.equal(productModelColumn(reportColumns('report-details', {}))?.hideInSetting, true);
  assert.equal(productModelColumn(reportColumns('report-details', {}))?.hideInTable, true);
  assert.equal(productModelColumn(reportColumns('report-stock-summary', {}))?.hideInSetting, true);
  assert.equal(productModelColumn(agingColumns({}))?.hideInTable, true);
  assert.equal(productModelColumn(turnoverColumns({}))?.hideInSetting, true);
  assert.equal(productModelColumn(varianceColumns())?.hideInSetting, true);
  // 流水字段常量不含独立规格列；商品列/导出仍合并显示规格，不会出现第二个规格列。
  assert.equal(productModelColumn(ledgerColumns()), undefined);

  const oldSort = normalizeReportState('report-count-variance', {
    fromDay: '2026-01-01',
    toDay: '2026-01-31',
    direction: 'asc',
    sortBy: 'documentNo',
    scope: 'diff',
  });
  assert.equal(oldSort.params.direction, 'all');
  assert.equal(oldSort.params.sortBy, 'documentNo');
  assert.equal(oldSort.params.sortDirection, 'asc');
  assert.equal(oldSort.patch.sortDirection, 'asc');
  assert.equal(oldSort.notices[0]?.code, 'variance-sort-normalized');
  assert.doesNotThrow(() => reportCountVarianceQuerySchema.parse(oldSort.params));
  const independent = normalizeReportState('report-count-variance', {
    fromDay: '2026-01-01',
    toDay: '2026-01-31',
    direction: 'shortage',
    sortBy: 'countDate',
    sortDirection: 'asc',
    scope: 'all',
  });
  assert.equal(independent.params.direction, 'shortage');
  assert.equal(independent.params.sortDirection, 'asc');
  assert.doesNotThrow(() => reportCountVarianceQuerySchema.parse(independent.params));

  let sorted: string | undefined;
  const columns = varianceColumns({
    params: { sortBy: 'countDate', sortDirection: 'asc' },
    onSort: (field) => {
      sorted = field;
    },
  });
  const countDate = columns.find((column) => column.dataIndex === 'countDate')!;
  assert.equal(countDate.title, '盘点日期');
  const header = countDate.onHeaderCell?.({} as never) as Record<string, unknown>;
  assert.equal(header['aria-sort'], 'ascending');
  (header.onClick as () => void)();
  assert.equal(sorted, 'countDate');
});

test('P20 N13/N14/N16 asOf 白名单与非报表禁用；category 保留；流水链接不带 basis', () => {
  const asOf = '2026-02-01T00:00:00+08:00';
  const base: ListParams = {
    fromDay: '2026-01-01',
    toDay: '2026-01-31',
    scope: 'inventory',
    basis: 'posted',
    asOf,
    category: 'calculable',
  };
  const details = queryOf(reportLink('/reports/details', base, detailDirectionParams('outbound')));
  assert.equal(details.asOf, asOf);
  assert.equal(details.movement, 'outbound');
  assert.equal(details.category, undefined);
  assert.doesNotThrow(() => reportQuerySchema.parse(details));
  const aging = queryOf(reportLink('/reports/aging', base, { cutoffDay: '2026-01-31' }));
  assert.equal(aging.asOf, asOf);
  assert.doesNotThrow(() =>
    reportAgingQuerySchema.parse({ ...aging, cutoffDay: aging.cutoffDay ?? '2026-01-31' }),
  );
  const variance = queryOf(
    reportLink('/reports/count-variance', { fromDay: base.fromDay, toDay: base.toDay, basis: 'posted', asOf }),
  );
  assert.equal(variance.asOf, undefined);
  assert.equal(variance.basis, undefined);
  assert.equal(variance.direction, undefined);
  assert.doesNotThrow(() => reportCountVarianceQuerySchema.parse(variance));

  const drill = reportDrilldown('/reports/turnover', base, monthRange(base, '2026-01', '2026-04-07'));
  const drillQuery = queryOf(drill);
  assert.equal(drillQuery.asOf, asOf);
  assert.equal(drillQuery.category, 'calculable');
  assert.equal(drillQuery.sourceMovement, undefined);
  assert.equal(drillQuery.fromDay, '2026-01-01');
  assert.equal(drillQuery.toDay, '2026-01-31');
  assert.doesNotThrow(() => reportTurnoverQuerySchema.parse({ ...drillQuery, scope: 'inventory' }));
  const monthly = queryOf(
    chartDrilldown('monthly', base, { name: '2026-01', seriesIndex: 2 }),
  );
  assert.equal(monthly.category, undefined);
  assert.equal(monthly.asOf, asOf);

  const today = reportToday();
  assert.equal(canOpenStock({ cutoffDay: today, asOf }), false);
  assert.equal(canOpenStock({ cutoffDay: today }), true);
  const agingParams: ListParams = { cutoffDay: today, asOf };
  assert.equal(
    rowDrilldown('report-aging', agingParams, { warehouseCode: 'W01', productCode: 'P001' }),
    undefined,
  );
  assert.ok(
    rowDrilldown('report-aging', { cutoffDay: today }, { warehouseCode: 'W01', productCode: 'P001' })?.startsWith(
      '/stock/query?',
    ),
  );
  assert.equal(
    rowDrilldown('report-details', { ...base, asOf }, { documentId: 'doc-1', directionLabel: '入库' }),
    undefined,
  );
  const doc = rowDrilldown('report-details', { ...base, asOf: undefined }, { documentId: 'doc-1', directionLabel: '入库' });
  assert.ok(doc?.startsWith('/inbound/doc-1?'));
  assert.ok(doc?.includes('basis=posted'));

  const ledgerFromVariance = queryOf(
    reportLink('/reports/stock-ledger', {
      fromDay: '2026-01-01',
      toDay: '2026-01-31',
      basis: 'posted',
      scope: 'inventory',
      movement: 'inbound',
      type: 'correction',
      types: 'correction',
    }),
  );
  assert.equal(ledgerFromVariance.basis, undefined);
  assert.equal(ledgerFromVariance.movement, undefined);
  assert.equal(ledgerFromVariance.scope, undefined);
  assert.equal(ledgerFromVariance.types, 'correction');
  assert.doesNotThrow(() => stockJournalReportQuerySchema.parse(ledgerFromVariance));
  assert.match(reportInteractionCopy.facetCountHint, /报表行数/);
});

test('P20 N12 报表精度统一：周转次数4位/天数1位/百分比1位/吨4位/单件重量1位，KPI/表格/图表/Tooltip一致', () => {
  assert.equal(formatTurnoverCount(0.0038), '0.0038');
  assert.equal(formatTurnoverCount(1.2), '1.2000');
  assert.equal(formatTurnoverCount(0), '0.0000');
  assert.equal(formatTurnoverCount(null), '—');
  assert.equal(formatTurnoverDays(32.468), '32.5');
  assert.equal(formatTurnoverDays(0), '0.0');
  assert.equal(formatTurnoverDays(null), '—');
  assert.equal(formatPercentRatio(0.8), '80.0%');
  assert.equal(formatPercentRatio(0), '0.0%');
  assert.equal(formatPercentRatio(null), '—');
  assert.equal(formatPercentText('36.36%'), '36.4%');
  assert.equal(formatPercentText('80.00%'), '80.0%');
  assert.equal(formatPercentText('0.00%'), '0.0%');
  assert.equal(formatPercentText('—'), '—');
  assert.equal(formatTonnesGrams(72_000_000), '72.0000');
  assert.equal(formatTonnesText('12.3'), '12.3000');
  assert.equal(formatKgGrams(302_000), '302.0');
  assert.equal(formatKgGrams(null), '—');
  // P20 V09/F-04：流水抽屉前后值/本次变动吨主包副（吨 4 位、包整数、正负号保留）。
  assert.equal(formatReportQuantity(318, 95_713_500, '包'), '95.7135 吨 / 318 包');
  assert.equal(formatReportQuantity(0, 0, '包'), '0.0000 吨 / 0 包');
  assert.equal(formatReportQuantity(null, null, '包'), '—');
  assert.equal(formatReportQuantity(2, 1_000_000, '件'), '1.0000 吨 / 2 件');
  assert.equal(formatReportDelta(-1, -300_000, '包'), '-0.3000 吨 / -1 包');
  assert.equal(formatReportDelta(1, 300_000, '包'), '+0.3000 吨 / +1 包');
  assert.equal(formatReportDelta(0, 0, '件'), '0.0000 吨 / 0 件');
  assert.equal(formatCoverageGrams(5_000_000, 1_000_000), '80.0%');
  assert.equal(formatCoverageGrams(5_000_000, null), '—');
  assert.equal(formatCoverageGrams(0, 0), '—');
  assert.equal(formatOver90Grams(2_000_000, 5_000_000), '40.0%');
  assert.equal(formatOver90Grams(null, 5_000_000), '—');
  assert.equal(formatOver90Grams(1, 0), '—');
  assert.equal(formatInteger(12), '12');

  // 表格展示精度（未知沿用表格「-」，真实零为数值 0）。
  assert.equal(reportSpecialCellText('turns', '1.2345'), '1.2345');
  assert.equal(reportSpecialCellText('turns', null), '-');
  assert.equal(reportSpecialCellText('turnoverDays', '32.46'), '32.5');
  assert.equal(reportSpecialCellText('turnoverDays', 0), '0.0');
  assert.equal(reportSpecialCellText('averageInventory', '2.3'), '2.3000');
  assert.equal(reportSpecialCellText('coverage', '80.00%'), '80.0%');
  assert.equal(reportSpecialCellText('coverage', null), '-');
  assert.equal(
    reportSpecialRecordText('coverage', { closingGrams: 5_000_000, unagedGrams: 1_000_000 }),
    '80.0%',
  );
  assert.equal(
    reportSpecialRecordText('coverage', { closingGrams: null, unagedGrams: null, coverage: null }),
    '-',
  );
  assert.equal(reportSpecialCellText('pieceWeightGrams', 302_000), '302.0');
  assert.equal(reportSpecialCellText('pieceWeightGrams', null), '-');
  assert.equal(reportSpecialCellText('weightGrams', 1), undefined);

  const summary = {
    kpis: [
      { key: 'turns', value: 0.0038, unit: 'times' },
      { key: 'turnoverDays', value: 32.468, unit: 'days' },
      { key: 'netOutboundGrams', value: 1_234_567, unit: 'grams' },
      { key: 'averageInventoryGrams', value: 2_000_000, unit: 'grams' },
      { key: 'closingGrams', value: 5_000_000, unit: 'grams' },
      { key: 'over90Grams', value: 2_000_000, unit: 'grams' },
      { key: 'unagedGrams', value: 1_000_000, unit: 'grams' },
      { key: 'coverage', value: 0.8, unit: 'ratio' },
    ],
  } as unknown as ReportSummary;
  const turnoverCards = turnoverMetricCards(summary, { details: '/reports/details' });
  assert.equal(turnoverCards.find((card) => card.key === 'turns')?.value, '0.0038');
  assert.equal(turnoverCards.find((card) => card.key === 'turnoverDays')?.value, '32.5');
  assert.equal(turnoverCards.find((card) => card.key === 'netOutboundGrams')?.value, '1.2346');
  assert.equal(turnoverCards.find((card) => card.key === 'averageInventoryGrams')?.value, '2.0000');
  assert.equal(turnoverCards.find((card) => card.key === 'netOutboundGrams')?.label, '净出库（吨）');
  assert.equal(turnoverCards.find((card) => card.key === 'averageInventoryGrams')?.label, '平均库存（吨）');

  const agingChart: ReportAgingChart = {
    kind: 'aging',
    empty: false,
    emptyReason: null,
    buckets: [1_000_000, 1_000_000, 1_000_000, 1_000_000, 0] as never,
    unagedGrams: 1_000_000,
    closingGrams: 5_000_000,
    over90Percent: '40.00%',
    reasons: [],
  } as never;
  const agingCards = agingMetricCards(summary, agingChart, {});
  assert.equal(agingCards.find((card) => card.key === 'over90')?.value, '40.0%');
  assert.equal(agingCards.find((card) => card.key === 'coverage')?.value, '80.0%');
  assert.equal(agingCards.find((card) => card.key === 'closingGrams')?.value, '5.0000');
  assert.equal(agingCards.find((card) => card.key === 'closingGrams')?.label, '截止库存（吨）');
  assert.equal(agingCards.find((card) => card.key === 'unagedGrams')?.label, '不可归龄（吨）');
  const agingPresentationValue = agingPresentation(agingChart, {} as never);
  assert.equal(agingPresentationValue.stats[1]?.value, '40.0%');

  // 独立审查 06：汇总/流水重量主值标题明确吨单位；流水副行不重复吨数。
  const stockCards = stockSummaryMetricCards(
    {
      kpis: [
        { key: 'inboundGrams', value: 1_000_000, unit: 'grams' },
        { key: 'outboundGrams', value: 2_000_000, unit: 'grams' },
      ],
    } as unknown as ReportSummary,
    {
      openingGrams: 5_000_000,
      openingPackages: 5,
      inboundGrams: 1_000_000,
      inboundPackages: 1,
      outboundGrams: 2_000_000,
      outboundPackages: 2,
      adjustmentGrams: 0,
      adjustmentPackages: 0,
      closingGrams: 400_000,
      closingPackages: 4,
      differenceGrams: 0,
    } as never,
    { inbound: '/i', outbound: '/o', all: '/a', closing: '/c' },
  );
  assert.equal(stockCards.find((card) => card.key === 'openingGrams')?.label, '期初（吨）');
  assert.equal(stockCards.find((card) => card.key === 'inboundGrams')?.label, '入库（吨）');
  assert.equal(stockCards.find((card) => card.key === 'outboundGrams')?.label, '出库（吨）');
  assert.equal(stockCards.find((card) => card.key === 'adjustmentGrams')?.label, '调整（吨）');
  assert.equal(stockCards.find((card) => card.key === 'closingGrams')?.label, '期末（吨）');
  assert.equal(stockCards.find((card) => card.key === 'inboundGrams')?.detail, '1 包');
  assert.equal(stockCards.find((card) => card.key === 'closingGrams')?.detail, '差额 0.0000 吨');
  assert.equal(
    stockCards.find((card) => card.key === 'inboundGrams')?.ariaLabel,
    '入库（吨） 1.0000 吨，查看入库明细',
  );
  const journalCards = journalMetricCards(
    {
      kpis: [
        { key: 'movementCount', value: 3, unit: 'count' },
        { key: 'inboundGrams', value: 1_200_000, unit: 'grams' },
        { key: 'inboundPackages', value: 7, unit: 'packages' },
        { key: 'outboundGrams', value: 300_000, unit: 'grams' },
        { key: 'outboundPackages', value: 1, unit: 'packages' },
        { key: 'closingGrams', value: 900_000, unit: 'grams' },
        { key: 'closingPackages', value: 3, unit: 'packages' },
      ],
    } as unknown as ReportSummary,
    { inbound: '/i', outbound: '/o', closing: '/c' },
  );
  assert.equal(journalCards.find((card) => card.key === 'inboundGrams')?.label, '本期入库（吨）');
  assert.equal(journalCards.find((card) => card.key === 'outboundGrams')?.label, '本期出库（吨）');
  assert.equal(journalCards.find((card) => card.key === 'closingGrams')?.label, '期末结存（吨）');
  assert.equal(journalCards.find((card) => card.key === 'inboundGrams')?.detail, '7 包');
  assert.equal(journalCards.find((card) => card.key === 'outboundGrams')?.detail, '1 包');
  assert.equal(journalCards.find((card) => card.key === 'closingGrams')?.detail, '3 包');
  assert.equal(journalCards.find((card) => card.key === 'movementCount')?.label, '本期变动笔数');

  const varianceCards = varianceMetricCards(
    {
      kpis: [
        {
          key: 'differenceLines',
          value: 1,
          unit: 'count',
          // 服务端详情仍可能给 2 位；Web 最终展示统一 1 位百分比。
          detail: '2 行中 1 行 · 准确率 50.00%',
        },
      ],
    } as unknown as ReportSummary,
    {
      totalLines: 2,
      differenceLines: 1,
      accuracy: 0.5,
    } as unknown as ReportCountVarianceTotals,
  );
  assert.equal(
    varianceCards.find((card) => card.key === 'differenceLines')?.detail,
    '2 行中 1 行 · 准确率 50.0%',
  );

  const turnoverPoint = {
    month: '2026-01',
    fromDay: '2026-01-01',
    toDay: '2026-01-31',
    days: 31,
    netOutboundGrams: 1_234_567,
    dailyClosingGramsSum: 2_000_000,
    turns: '0.0038',
    turnoverDays: '32.468',
    reasons: [],
  };
  const turnoverChart = {
    kind: 'turnover',
    empty: false,
    emptyReason: null,
    totals: {
      days: 31,
      netOutboundGrams: 1_234_567,
      dailyClosingGramsSum: 2_000_000,
      turns: '0.0038',
      turnoverDays: '32.468',
      reasons: [],
    },
    points: [turnoverPoint],
    reasons: [],
  } as never as ReportTurnoverChart;
  assert.equal(
    turnoverTooltipText(turnoverPoint as never),
    '2026-01-01 ~ 2026-01-31\n周转天数：32.5\n出库：1.2346 吨\n',
  );
  const turnoverPresentationValue = turnoverPresentation(turnoverChart, {} as never);
  assert.match(turnoverPresentationValue.description, /2026-01 32\.5 天/);
  assert.equal(turnoverPresentationValue.stats[0]?.value, '0.0038');
  assert.equal(turnoverPresentationValue.stats[1]?.value, '32.5');
});

test('P20 IR-01 盘点差异四态：Web 表格与导出同源显示未盘/相符/盘盈/盘亏', () => {
  const direction = listFields['report-count-variance'].find((field) => field.key === 'directionLabel');
  assert.ok(direction);
  for (const label of ['未盘', '相符', '盘盈', '盘亏'])
    assert.equal(listCellText('report-count-variance', direction, { directionLabel: label }), label);
});

test('P20 Wave7 F03 O-1：报告视图菜单 Tab 先关闭菜单并回触发按钮，P10 视图动作不变', () => {
  const source = readFileSync(new URL('../src/features/reports/report-view-menu.tsx', import.meta.url), 'utf8');
  // 菜单项上按 Tab：先关闭菜单并聚焦触发按钮（不再出现「菜单开时焦点落到触发按钮」）。
  assert.match(source, /if \(event\.key === 'Tab'\) \{\s*event\.preventDefault\(\);\s*event\.stopPropagation\(\);\s*setOpen\(false\);\s*trigger\.current\?\.focus/);
  // 焦点在触发按钮且菜单打开时按 Tab：先关闭菜单再自然离开。
  assert.match(source, /event\.key === 'Tab' && open/);
  // P10 保存/重命名/设为默认/取消默认/删除仍走原 model 方法（行为/key/schema 未改）。
  for (const marker of [
    'model.save(trimmed)',
    'model.rename(current.name, trimmed)',
    'model.setDefault(current.name)',
    'model.clearDefault()',
    'model.remove(current.name)',
  ]) {
    assert.equal(source.includes(marker), true, marker);
  }
});
