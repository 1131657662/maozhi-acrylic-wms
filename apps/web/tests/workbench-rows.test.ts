import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { theme } from 'antd';
import type { Workbench, WorkbenchMetric, WorkbenchTodo } from '@wms/contracts';
import { chartTheme } from '../src/features/reports/chart-theme';
import { T1_THEME_TOKENS } from '../src/theme/design-tokens';
import {
  formatPackages,
  formatPercent,
  formatTonnes,
  paths,
  text,
} from '../src/features/workbench/display';
import {
  expectedTrendDays,
  inspectTrend,
  mergeQueueRows,
  queueCounts,
  queueMeta,
  queueModel,
  queueTags,
  sparklineModel,
  timeBasis,
  trendDateIssue,
  trendModel,
  trendTotals,
  type TrendPoints,
} from '../src/features/workbench/rows';

const AS_OF = '2026-12-12T04:30:00.000Z';

function metric(value: number | null, unit: WorkbenchMetric['unit'] = '单', reason: string | null = null): WorkbenchMetric {
  return { value, unit, period: { from: AS_OF, to: AS_OF }, basis: 'posted', verification: 'verified', reason };
}

function todo(overrides: Partial<WorkbenchTodo> & Pick<WorkbenchTodo, 'href'>): WorkbenchTodo {
  return {
    number: 'DOC-' + overrides.href,
    label: '计划中',
    at: AS_OF,
    warehouse: '成品仓',
    elapsedHours: 1,
    overdue: false,
    ...overrides,
  };
}

function quantity(grams: number | null, packages: number | null, reason: string | null = null) {
  return {
    grams: metric(grams, '克', reason),
    packages: metric(packages, '包', reason),
  };
}

function point(day: string, inbound: [number | null, number | null], outbound: [number | null, number | null]) {
  return { day, inbound: quantity(...inbound), outbound: quantity(...outbound) };
}

function pendingWith(overrides: {
  stale?: WorkbenchTodo[];
  inbound?: WorkbenchTodo[];
  outbound?: WorkbenchTodo[];
  stocktake?: WorkbenchTodo[];
  counts?: Partial<Record<'stale' | 'inbound' | 'outbound' | 'stocktake', number | null>>;
}): NonNullable<Workbench['pending']['data']> {
  const counts = overrides.counts ?? {};
  const group = (key: 'stale' | 'inbound' | 'outbound' | 'stocktake', items: WorkbenchTodo[] = []) => ({
    count: metric(counts[key] === undefined ? items.length : counts[key]),
    items,
  });
  return {
    total: metric(5),
    inbound: group('inbound', overrides.inbound),
    outbound: group('outbound', overrides.outbound),
    stocktake: group('stocktake', overrides.stocktake),
    stale: group('stale', overrides.stale),
    historyReason: '',
    missingScanTime: metric(0),
  };
}

function block(
  data: NonNullable<Workbench['pending']['data']> | null,
  reason: string | null = null,
): Workbench['pending'] {
  return { verification: data ? 'verified' : 'failed', reason, data };
}

test('吨/包/百分数使用同一套格式口径', () => {
  assert.deepEqual(
    [null, 0, 1_200, 9_999, 10_000, 1_235_000, -500_000, -5_000].map(formatTonnes),
    ['—', '0.00', '0.0012', '0.0100', '0.01', '1.24', '-0.50', '-0.0050'],
  );
  assert.equal(formatTonnes(undefined), '—');
  assert.equal(formatPackages(1_234), '1,234');
  assert.equal(formatPackages(null), '—');
  assert.equal(formatPercent(12.44), '12.4');
  assert.equal(formatPercent(12), '12');
  assert.equal(text.createdDays(2), '建单已 2 天');
  assert.equal(text.lockedHours('3.0 小时'), '已锁仓 3.0 小时');
  assert.equal(text.stocktakeDataTime, '盘点数据时间');
  assert.equal(text.noStocktake, '当前没有进行中的盘点');
  assert.equal(text.backToAll, '返回全部待办');
  assert.ok(!text.stocktakeDataTime.includes('快照'));
});

test('同一张单按 href 合并、状态按类型顺序叠加且不再重复', () => {
  const data = pendingWith({
    stale: [todo({ href: '/outbound/1', elapsedHours: 30, overdue: true, at: '2026-12-10T00:00:00.000Z' })],
    inbound: [todo({ href: '/outbound/1', elapsedHours: 30, label: '待确认' })],
    outbound: [todo({ href: '/outbound/3', elapsedHours: 10 })],
    stocktake: [
      todo({ href: '/stocktakes/4', elapsedHours: 50, label: '盘点中' }),
      todo({ href: '/stocktakes/5', elapsedHours: 2, overdue: true, label: '盘点中' }),
    ],
  });
  const rows = mergeQueueRows(data);
  assert.equal(rows.length, 4);
  assert.equal(new Set(rows.map((row) => row.href)).size, 4);
  const merged = rows.find((row) => row.href === '/outbound/1')!;
  assert.equal(merged.kind, 'stale');
  assert.deepEqual(merged.kinds, ['stale', 'inbound']);
  assert.deepEqual(merged.states, [text.stale, text.inboundPending]);
  assert.deepEqual(queueTags(merged), [text.stale, text.inboundPending]);
  assert.equal(merged.at, '2026-12-10T00:00:00.000Z');
  const overdueStocktake = rows.find((row) => row.href === '/stocktakes/5')!;
  assert.deepEqual(queueTags(overdueStocktake), [text.stocktake, text.overdue]);
});

test('排序：已超时优先；其余 入库 → 出库 → 盘点，再按已持续时长降序', () => {
  const rows = mergeQueueRows(
    pendingWith({
      stale: [todo({ href: '/outbound/1', elapsedHours: 30, overdue: true })],
      inbound: [todo({ href: '/inbound/2', elapsedHours: 5 })],
      outbound: [todo({ href: '/outbound/3', elapsedHours: 10 })],
      stocktake: [
        todo({ href: '/stocktakes/4', elapsedHours: 50 }),
        todo({ href: '/stocktakes/5', elapsedHours: 2, overdue: true }),
      ],
    }),
  );
  assert.deepEqual(
    rows.map((row) => row.href),
    ['/outbound/1', '/stocktakes/5', '/inbound/2', '/outbound/3', '/stocktakes/4'],
  );
});

test('行内时间依据按类型解释，盘点使用「盘点数据时间」且不出现「快照」', () => {
  const data = pendingWith({
    stale: [todo({ href: '/outbound/1', elapsedHours: 30, overdue: true })],
    inbound: [todo({ href: '/inbound/2', elapsedHours: 5, at: '2026-12-10T04:30:00.000Z' })],
    stocktake: [
      todo({ href: '/stocktakes/4', elapsedHours: 50, at: '2026-12-12T02:00:00.000Z' }),
      todo({ href: '/stocktakes/6', elapsedHours: 1, at: null }),
    ],
  });
  const rows = mergeQueueRows(data);
  assert.equal(timeBasis(rows.find((row) => row.href === '/outbound/1')!, AS_OF), '距扫码结束 30.0 小时');
  assert.equal(timeBasis(rows.find((row) => row.href === '/inbound/2')!, AS_OF), '建单已 2 天');
  assert.equal(
    timeBasis(rows.find((row) => row.href === '/stocktakes/4')!, AS_OF),
    '盘点数据时间 2026-12-12 10:00:00 · 已锁仓 50.0 小时',
  );
  assert.equal(timeBasis(rows.find((row) => row.href === '/stocktakes/6')!, AS_OF), '—');
  assert.ok(!timeBasis(rows.find((row) => row.href === '/stocktakes/4')!, AS_OF).includes('快照'));
});

test('计数、chips 与 meta 行：唯一列表入口只按当前分类给出', () => {
  const counts = { stale: 3, inbound: 4, outbound: 0, stocktake: 1 };
  const rows = mergeQueueRows(
    pendingWith({
      stale: [todo({ href: '/outbound/1', overdue: true })],
      inbound: [todo({ href: '/inbound/2' }), todo({ href: '/inbound/3' })],
      stocktake: [todo({ href: '/stocktakes/4' })],
    }),
  );
  assert.deepEqual(queueCounts(pendingWith({ counts })), counts);
  assert.deepEqual(
    queueModel(block(pendingWith({ counts })), 'inbound').chips.map((chip) => [chip.key, chip.count]),
    [
      ['all', null],
      ['stale', 3],
      ['inbound', 4],
      ['outbound', 0],
      ['stocktake', 1],
    ],
  );
  const meta = queueMeta(rows, 'inbound', counts);
  assert.equal(meta.label, '本页展示 2 张');
  assert.deepEqual(meta.entry, { label: '查看全部 4 张', href: paths.pending });
  assert.deepEqual(queueMeta(rows, 'inbound', { ...counts, inbound: 2 }).entry, {
    label: '在列表中查看',
    href: paths.pending,
  });
  assert.deepEqual(queueMeta(rows, 'inbound', { ...counts, inbound: null }).entry, {
    label: '在列表中查看',
    href: paths.pending,
  });
  assert.deepEqual(queueMeta(rows, 'inbound', { ...counts, inbound: 0 }).entry, {
    label: '在列表中查看',
    href: paths.pending,
  });
  assert.equal(queueMeta(rows, 'all', counts).entry, null);
});

test('空态三分法：分类 0 只返回全部待办，列表入口留在 meta 行', () => {
  const onlyStocktake = pendingWith({ stocktake: [todo({ href: '/stocktakes/4' })], counts: { inbound: 0 } });
  const emptyCategory = queueModel(block(onlyStocktake), 'inbound');
  assert.equal(emptyCategory.empty?.kind, 'category-empty');
  assert.equal(emptyCategory.empty?.message, '当前没有待确认入库单');
  assert.equal(emptyCategory.empty?.resetToAll, true);
  assert.deepEqual(emptyCategory.empty?.entries, []);
  assert.deepEqual(emptyCategory.meta.entry, { label: '在列表中查看', href: paths.pending });

  const limitedCategory = pendingWith({ stocktake: [todo({ href: '/stocktakes/4' })], counts: { inbound: 5 } });
  const limited = queueModel(block(limitedCategory), 'inbound');
  assert.equal(limited.empty?.kind, 'category-limited');
  assert.equal(limited.empty?.message, '本页未返回待确认入库明细，待确认入库共 5 张');
  assert.deepEqual(limited.empty?.entries, []);
  assert.equal(limited.empty?.resetToAll, false);
  assert.deepEqual(limited.meta.entry, { label: '查看全部 5 张', href: paths.pending });
});

test('空态：全部工作量含盘点；为 0 才写今天没有待处理事项', () => {
  const cleared = pendingWith({ counts: { stale: 0, inbound: 0, outbound: 0, stocktake: 0 } });
  const empty = queueModel(block(cleared), 'all');
  assert.equal(empty.workTotal, 0);
  assert.equal(empty.empty?.kind, 'all-empty');
  assert.equal(empty.empty?.message, '今天没有待处理事项');
  assert.deepEqual(empty.empty?.entries, [{ label: '去登记入库', href: paths.registerInbound }]);

  const limited = queueModel(
    block(pendingWith({ counts: { stale: 0, inbound: 2, outbound: 3, stocktake: 1 } })),
    'all',
  );
  assert.equal(limited.workTotal, 6);
  assert.equal(limited.empty?.kind, 'all-limited');
  assert.equal(limited.empty?.message, '本页未返回待办明细，共 6 张');
  assert.deepEqual(
    limited.empty?.entries.map((entry) => entry.href),
    [paths.pending, paths.pendingOutbound, paths.counting],
  );
});

test('待办块失败：原因 + 重试，不伪造 0', () => {
  const model = queueModel(block(null, '待办加载失败，请重试'), 'all');
  assert.equal(model.empty?.kind, 'failed');
  assert.equal(model.empty?.message, '待办加载失败，请重试');
  assert.equal(model.empty?.retry, true);
  assert.deepEqual(model.empty?.entries, []);
  assert.equal(model.meta.shown, 0);
});

function trendFixture(overrides: { dayShift?: number; allZero?: boolean; missingInboundPackagesOn?: number } = {}): TrendPoints {
  return expectedTrendDays('2026-12-12T15:00:00.000Z').map((day, index) => {
    const targetDay = overrides.dayShift ? shiftDay(day, overrides.dayShift) : day;
    const zero = overrides.allZero === true;
    const inboundPackages = overrides.missingInboundPackagesOn === index ? null : zero ? 0 : 2;
    return point(targetDay, [zero ? 0 : 1_000_000, inboundPackages], [zero ? 0 : 500_000, zero ? 0 : 1]);
  });
}

function shiftDay(day: string, delta: number): string {
  const [year, month, date] = day.split('-').map(Number);
  return new Date(Date.UTC(year!, month! - 1, date! + delta)).toISOString().slice(0, 10);
}

test('趋势日期集合：按 asOf 上海业务日生成 14 天，含当天', () => {
  const days = expectedTrendDays('2026-12-12T15:00:00.000Z');
  assert.equal(days.length, 14);
  assert.equal(new Set(days).size, 14);
  assert.equal(days[0], '2026-11-29');
  assert.equal(days[13], '2026-12-12');
});

test('趋势日期重复/整体偏移/缺失都判为不完整', () => {
  const valid = trendFixture();
  assert.equal(inspectTrend(valid, '2026-12-12T15:00:00.000Z').status, 'ready');

  const duplicated = valid.map((item, index) => (index === 13 ? { ...item, day: valid[12]!.day } : item));
  const duplicate = inspectTrend(duplicated, '2026-12-12T15:00:00.000Z');
  assert.equal(duplicate.status, 'incomplete');
  assert.equal(duplicate.datesValid, false);
  assert.equal(duplicate.present, 13);
  assert.deepEqual(duplicate.duplicateDays, [valid[12]!.day]);
  assert.deepEqual(duplicate.missingDays, [valid[13]!.day]);

  const shifted = inspectTrend(trendFixture({ dayShift: 1 }), '2026-12-12T15:00:00.000Z');
  assert.equal(shifted.status, 'incomplete');
  assert.equal(shifted.present, 13);
  assert.deepEqual(shifted.missingDays, ['2026-11-29']);
  assert.deepEqual(shifted.extraDays, ['2026-12-13']);

  const missingRows = inspectTrend(valid.slice(0, 13), '2026-12-12T15:00:00.000Z');
  assert.equal(missingRows.status, 'incomplete');
  assert.deepEqual(missingRows.missingDays, ['2026-12-12']);
  assert.equal(missingRows.present, 13);
});

test('多出日期：14 个应有日期都在但仍有 15 行时判为集合不一致', () => {
  const valid = trendFixture();
  const extra = inspectTrend(
    [...valid, point('2026-12-13', [1_000_000, 2], [500_000, 1])],
    '2026-12-12T15:00:00.000Z',
  );
  assert.equal(extra.status, 'incomplete');
  assert.equal(extra.datesValid, false);
  assert.equal(extra.rows, 15);
  assert.equal(extra.present, 14);
  assert.deepEqual(extra.extraDays, ['2026-12-13']);
  assert.deepEqual(extra.missingDays, []);
  assert.deepEqual(trendDateIssue(extra), { extraDays: 1, duplicateDays: 0, allExpectedPresent: true });
  assert.equal(trendModel([...valid, point('2026-12-13', [0, 0], [0, 0])], '2026-12-12T15:00:00.000Z').totals, null);
});

test('趋势全零与缺数≠无作业', () => {
  const zero = inspectTrend(trendFixture({ allZero: true }), '2026-12-12T15:00:00.000Z');
  assert.equal(zero.status, 'zero');
  assert.equal(zero.allZero, true);
  assert.equal(zero.complete, true);

  const missing = inspectTrend(
    trendFixture({ missingInboundPackagesOn: 3 }),
    '2026-12-12T15:00:00.000Z',
  );
  assert.equal(missing.status, 'missing');
  assert.equal(missing.complete, false);
  assert.equal(missing.allZero, false);
  assert.equal(missing.missingInboundDays, 1);
  assert.equal(missing.missingOutboundDays, 0);
});

test('合计逐项独立：包数缺失不连坐吨数，净额只依赖两侧重量', () => {
  const totals = trendTotals(trendFixture({ missingInboundPackagesOn: 2 }));
  assert.equal(totals.inboundGrams.value, 14_000_000);
  assert.equal(totals.inboundPackages.value, null);
  assert.match(totals.inboundPackages.reason ?? '', /汇总依据不足/);
  assert.equal(totals.outboundGrams.value, 7_000_000);
  assert.equal(totals.outboundPackages.value, 14);
  assert.equal(totals.netGrams.value, 7_000_000);
  assert.equal(totals.netGrams.reason, null);

  const broken = trendFixture().map((item, index) =>
    index === 0 ? point(item.day, [null, 2], [500_000, 1]) : item,
  );
  const brokenTotals = trendTotals(broken);
  assert.equal(brokenTotals.inboundGrams.value, null);
  assert.equal(brokenTotals.netGrams.value, null);
  assert.equal(brokenTotals.outboundGrams.value, 7_000_000);
});

test('日期集合不齐时隐藏合计，0 行/失败不给合计', () => {
  const valid = trendModel(trendFixture(), '2026-12-12T15:00:00.000Z');
  assert.equal(valid.inspection.status, 'ready');
  assert.equal(valid.totals?.netGrams.value, 7_000_000);

  const incomplete = trendModel(trendFixture().slice(0, 13), '2026-12-12T15:00:00.000Z');
  assert.equal(incomplete.inspection.status, 'incomplete');
  assert.equal(incomplete.totals, null);

  const failed = trendModel(null, '2026-12-12T15:00:00.000Z');
  assert.equal(failed.inspection.status, 'failed');
  assert.equal(failed.totals, null);
});

test('迷你线取 chartTheme 系列色，CSS 不再保留第二套系列色', () => {
  const colors = chartTheme(theme.getDesignToken({ token: T1_THEME_TOKENS }));
  assert.equal(colors.inbound, '#2D526D');
  assert.equal(colors.outbound, '#92541C');
  const css = readFileSync(new URL('../src/features/workbench/kpis.css', import.meta.url), 'utf8');
  assert.ok(!css.includes('wb-spark-inbound'));
  assert.ok(!css.includes('wb-spark-outbound'));
  const source = readFileSync(new URL('../src/features/workbench/sparkline.tsx', import.meta.url), 'utf8');
  assert.match(source, /chartTheme\(token\)/);
});

test('迷你线：缺值断线、未知不补 0、全零不画线', () => {
  assert.equal(sparklineModel([]).status, 'unknown');
  assert.equal(sparklineModel([null, null]).status, 'unknown');
  assert.equal(sparklineModel([0, 0, 0]).status, 'zero');
  assert.equal(sparklineModel([0, 0, 0]).path, '');
  const line = sparklineModel([0, 1, 2]);
  assert.equal(line.status, 'line');
  assert.match(line.path, /^M/);
  assert.match(line.path, / C/);
  assert.equal(line.dots.length, 3);
  const broken = sparklineModel([1, null, 2]);
  assert.deepEqual(broken.segments.map((segment) => segment.length), [1, 1]);
  assert.equal(broken.dots.length, 2);
  assert.ok(!line.path.includes('NaN'));
});
