import { WORKBENCH, listTime, type Workbench, type WorkbenchMetric } from '@wms/contracts';
import { formatPackages, paths, text, viewLimits } from './display';

/** 工作台待办块的数据体；pending 失败时调用方拿不到数据，只能读块级 reason。 */
export type WorkbenchPending = NonNullable<Workbench['pending']['data']>;
export type TrendPoints = NonNullable<Workbench['trend14d']['data']>;

export const TODO_KEYS = ['stale', 'inbound', 'outbound', 'stocktake'] as const;
export type TodoKind = (typeof TODO_KEYS)[number];
export type QueueFilter = 'all' | TodoKind;

const TODO_RANK: Record<TodoKind, number> = { stale: 0, inbound: 1, outbound: 2, stocktake: 3 };
const TODO_LABEL: Record<TodoKind, string> = {
  stale: text.stale,
  inbound: text.inboundPending,
  outbound: text.outboundPending,
  stocktake: text.stocktake,
};
const TODO_DOC_TYPE: Record<TodoKind, string> = {
  stale: text.outboundLine,
  inbound: text.inboundLine,
  outbound: text.outboundLine,
  stocktake: text.stocktakeType,
};
const TODO_LIST_HREF: Record<TodoKind, string> = {
  stale: paths.stale,
  inbound: paths.pending,
  outbound: paths.pendingOutbound,
  stocktake: paths.counting,
};

const UNKNOWN = text.unknown;

/** 合并后的一行一张单；`kinds` 保留该单出现的全部类型，用于本页 chips 过滤。 */
export interface QueueRow {
  href: string;
  number: string;
  warehouse: string;
  label: string;
  kind: TodoKind;
  kinds: TodoKind[];
  states: string[];
  at: string | null;
  elapsedHours: number | null;
  overdue: boolean;
}

/** 同一张单按 `href` 合并；已超时优先，其余按 入库 → 出库 → 盘点，再按已持续时长降序。 */
export function mergeQueueRows(pending: WorkbenchPending | null): QueueRow[] {
  if (!pending) return [];
  const rows = new Map<string, QueueRow>();
  for (const kind of TODO_KEYS) {
    for (const item of pending[kind].items) {
      const existing = rows.get(item.href);
      if (!existing) {
        rows.set(item.href, {
          href: item.href,
          number: item.number,
          warehouse: item.warehouse,
          label: item.label,
          kind,
          kinds: [kind],
          states: [TODO_LABEL[kind]],
          at: item.at,
          elapsedHours: item.elapsedHours,
          overdue: item.overdue,
        });
        continue;
      }
      if (!existing.kinds.includes(kind)) existing.kinds.push(kind);
      if (!existing.states.includes(TODO_LABEL[kind])) existing.states.push(TODO_LABEL[kind]);
      existing.overdue ||= item.overdue;
      existing.elapsedHours ??= item.elapsedHours;
      existing.at ??= item.at;
    }
  }
  return [...rows.values()].sort(compareQueueRows);
}

export function compareQueueRows(a: QueueRow, b: QueueRow): number {
  return (
    Number(b.overdue) - Number(a.overdue) ||
    TODO_RANK[a.kind] - TODO_RANK[b.kind] ||
    (b.elapsedHours ?? 0) - (a.elapsedHours ?? 0) ||
    a.href.localeCompare(b.href)
  );
}

export function queueDocumentType(row: QueueRow): string {
  return TODO_DOC_TYPE[row.kind];
}

/** 状态标签：同一张单的状态按类型叠标签；非「已扫码超时」的逾期单补「已超时」。 */
export function queueTags(row: QueueRow): string[] {
  if (row.overdue && !row.states.includes(text.stale)) return [...row.states, text.overdue];
  return [...row.states];
}

export function daysBetween(asOf: string, at: string | null): number | null {
  if (!at) return null;
  const diff = new Date(asOf).getTime() - new Date(at).getTime();
  if (!Number.isFinite(diff) || diff < 0) return null;
  return Math.floor(diff / WORKBENCH.dayMs);
}

export function elapsedText(hours: number): string {
  return `${hours.toFixed(1)} 小时`;
}

/**
 * 行内时间依据按类型解释（`at` 在不同组语义不同，不按组猜）：
 * 出库超时 = 距扫码结束；盘点 = 盘点数据时间（`at` 是盘点数据时间，不是锁仓起点）+ 已锁仓时长；
 * 入库/出库建单 = 建单已 N 天；缺值写「—」。
 */
export function timeBasis(row: QueueRow, asOf: string): string {
  if (row.kind === 'stale') {
    return row.elapsedHours === null ? UNKNOWN : `${text.scanEnd} ${elapsedText(row.elapsedHours)}`;
  }
  if (row.kind === 'stocktake') {
    if (!row.at || row.elapsedHours === null) return UNKNOWN;
    return `${text.stocktakeDataTime} ${listTime(row.at)} · ${text.lockedHours(elapsedText(row.elapsedHours))}`;
  }
  const days = daysBetween(asOf, row.at);
  return days === null ? UNKNOWN : text.createdDays(days);
}

export interface QueueCounts {
  stale: number | null;
  inbound: number | null;
  outbound: number | null;
  stocktake: number | null;
}

export function queueCounts(pending: WorkbenchPending | null): QueueCounts {
  return {
    stale: pending?.stale.count.value ?? null,
    inbound: pending?.inbound.count.value ?? null,
    outbound: pending?.outbound.count.value ?? null,
    stocktake: pending?.stocktake.count.value ?? null,
  };
}

export interface QueueChip {
  key: QueueFilter;
  label: string;
  count: number | null;
}

/** 「全部」不显示数字：本页合并数不是全量待办数，避免与分类 count 混用。 */
export function queueChips(counts: QueueCounts): QueueChip[] {
  return [
    { key: 'all', label: text.allFilter, count: null },
    ...TODO_KEYS.map((key) => ({ key, label: TODO_LABEL[key], count: counts[key] })),
  ];
}

export interface QueueEntry {
  label: string;
  href: string;
}

export interface QueueMeta {
  shown: number;
  label: string;
  entry: QueueEntry | null;
}

/** meta 行：本页展示 N 张；仅具体类型 chip 给唯一列表入口，「全部」不给单一列表链接。 */
export function queueMeta(rows: QueueRow[], filter: QueueFilter, counts: QueueCounts): QueueMeta {
  const shown = filter === 'all' ? rows.length : rows.filter((row) => row.kinds.includes(filter)).length;
  let entry: QueueEntry | null = null;
  if (filter !== 'all') {
    const count = counts[filter];
    const href = TODO_LIST_HREF[filter];
    entry = {
      label: count !== null && count > shown ? text.queueViewAllCount(count) : text.queueInList,
      href,
    };
  }
  return { shown, label: text.queueShown(shown), entry };
}

export function queueWorkTotal(counts: QueueCounts): number | null {
  const { inbound, outbound, stocktake } = counts;
  if (inbound === null || outbound === null || stocktake === null) return null;
  return inbound + outbound + stocktake;
}

export interface QueueEmptyState {
  kind: 'failed' | 'category-empty' | 'category-limited' | 'category-unknown' | 'all-empty' | 'all-limited';
  message: string;
  resetToAll: boolean;
  retry: boolean;
  entries: QueueEntry[];
}

export interface QueueModel {
  counts: QueueCounts;
  rows: QueueRow[];
  shownRows: QueueRow[];
  chips: QueueChip[];
  meta: QueueMeta;
  empty: QueueEmptyState | null;
  workTotal: number | null;
}

/**
 * 队列视图模型。空态三分法：分类 0 / 全部工作量 0 / 有计数但明细未返回。
 * 完整列表入口只留在 meta 行；分类 0 的空态只给「返回全部待办」，不重复列表地址。
 */
export function queueModel(block: Workbench['pending'], filter: QueueFilter): QueueModel {
  const rows = mergeQueueRows(block.data);
  const counts = queueCounts(block.data);
  const shownRows =
    filter === 'all' ? rows : rows.filter((row) => row.kinds.includes(filter));
  const workTotal = queueWorkTotal(counts);
  const meta = queueMeta(rows, filter, counts);
  return {
    counts,
    rows,
    shownRows,
    chips: queueChips(counts),
    meta,
    empty: shownRows.length ? null : queueEmptyState(block, filter, counts, workTotal),
    workTotal,
  };
}

function queueEmptyState(
  block: Workbench['pending'],
  filter: QueueFilter,
  counts: QueueCounts,
  workTotal: number | null,
): QueueEmptyState {
  if (block.data === null) {
    return {
      kind: 'failed',
      message: block.reason ?? text.failed,
      resetToAll: false,
      retry: true,
      entries: [],
    };
  }
  if (filter !== 'all') {
    const count = counts[filter];
    const label = TODO_LABEL[filter];
    if (count === 0) {
      return { kind: 'category-empty', message: text.noCategory(label), resetToAll: true, retry: false, entries: [] };
    }
    if (count === null) {
      return {
        kind: 'category-unknown',
        message: text.queueLimitedCategoryUnknown(label),
        resetToAll: true,
        retry: false,
        entries: [],
      };
    }
    return {
      kind: 'category-limited',
      message: text.queueLimitedCategory(label, count),
      resetToAll: false,
      retry: false,
      entries: [],
    };
  }
  if (workTotal === 0) {
    return {
      kind: 'all-empty',
      message: text.queueEmptyAll,
      resetToAll: false,
      retry: false,
      entries: [{ label: text.goRegisterInbound, href: paths.registerInbound }],
    };
  }
  const entries: QueueEntry[] = [];
  if ((counts.inbound ?? 0) > 0) entries.push({ label: text.viewInbound, href: paths.pending });
  if ((counts.outbound ?? 0) > 0) entries.push({ label: text.viewOutbound, href: paths.pendingOutbound });
  if ((counts.stocktake ?? 0) > 0) entries.push({ label: text.viewStocktake, href: paths.counting });
  return {
    kind: 'all-limited',
    message: workTotal === null ? text.queueLimitedAllUnknown : text.queueLimitedAll(workTotal),
    resetToAll: false,
    retry: false,
    entries,
  };
}

/* ---------------------------------- 趋势 ---------------------------------- */

export function businessDay(iso: string): string {
  return listTime(iso).slice(0, 10);
}

export function addDays(day: string, delta: number): string {
  const [year, month, date] = day.split('-').map(Number);
  return new Date(Date.UTC(year!, month! - 1, date! + delta)).toISOString().slice(0, 10);
}

/** 按 `asOf` 的上海业务日生成 14 个应有日期（含当天）。 */
export function expectedTrendDays(asOf: string, days = WORKBENCH.trendDays): string[] {
  const end = businessDay(asOf);
  return Array.from({ length: days }, (_, index) => addDays(end, index - (days - 1)));
}

export type TrendStatus = 'failed' | 'incomplete' | 'missing' | 'zero' | 'ready';

export interface TrendInspection {
  status: TrendStatus;
  expected: string[];
  rows: number;
  present: number;
  datesValid: boolean;
  complete: boolean;
  duplicateDays: string[];
  missingDays: string[];
  extraDays: string[];
  missingInboundDays: number;
  missingOutboundDays: number;
  allZero: boolean;
}

export interface TrendDateIssue {
  extraDays: number;
  duplicateDays: number;
  allExpectedPresent: boolean;
}

/**
 * 日期集合异常时区分「缺天」与「多天/重复」：全部应有日期都在但行数或唯一性不符时，
 * 不能再用「N/14 天」表述（否则会出现「14/14 天」的自相矛盾）。
 */
export function trendDateIssue(inspection: TrendInspection): TrendDateIssue | null {
  if (inspection.datesValid) return null;
  const extraDays = inspection.extraDays.length;
  const duplicateDays = inspection.duplicateDays.length;
  if (!extraDays && !duplicateDays) return null;
  return { extraDays, duplicateDays, allExpectedPresent: inspection.present === inspection.expected.length };
}

function metricMissing(quantity: TrendPoints[number]['inbound']): boolean {
  return quantity.grams.value === null || quantity.packages.value === null;
}

/** 日期集合校验：行数、唯一性与应有集合必须同时满足；重复/缺失/整体偏移都算异常。 */
export function inspectTrend(points: TrendPoints | null, asOf: string): TrendInspection {
  const expected = expectedTrendDays(asOf);
  const expectedSet = new Set(expected);
  const dayCounts = new Map<string, number>();
  for (const point of points ?? []) dayCounts.set(point.day, (dayCounts.get(point.day) ?? 0) + 1);
  const days = [...dayCounts.keys()];
  const present = expected.filter((day) => dayCounts.has(day)).length;
  const duplicateDays = days.filter((day) => (dayCounts.get(day) ?? 0) > 1);
  const missingDays = expected.filter((day) => !dayCounts.has(day));
  const extraDays = days.filter((day) => !expectedSet.has(day));
  const rows = points?.length ?? 0;
  const datesValid =
    points !== null &&
    rows === expected.length &&
    duplicateDays.length === 0 &&
    missingDays.length === 0 &&
    extraDays.length === 0;
  const missingInboundDays = points?.filter((point) => metricMissing(point.inbound)).length ?? 0;
  const missingOutboundDays = points?.filter((point) => metricMissing(point.outbound)).length ?? 0;
  const complete = datesValid && missingInboundDays === 0 && missingOutboundDays === 0;
  const allZero =
    complete &&
    points !== null &&
    points.every(
      (point) =>
        point.inbound.grams.value === 0 &&
        point.inbound.packages.value === 0 &&
        point.outbound.grams.value === 0 &&
        point.outbound.packages.value === 0,
    );
  const status: TrendStatus =
    points === null
      ? 'failed'
      : !datesValid
        ? 'incomplete'
        : missingInboundDays > 0 || missingOutboundDays > 0
          ? 'missing'
          : allZero
            ? 'zero'
            : 'ready';
  return {
    status,
    expected,
    rows,
    present,
    datesValid,
    complete,
    duplicateDays,
    missingDays,
    extraDays,
    missingInboundDays,
    missingOutboundDays,
    allZero,
  };
}

export interface TotalValue {
  value: number | null;
  reason: string | null;
}

export interface TrendTotals {
  inboundGrams: TotalValue;
  inboundPackages: TotalValue;
  outboundGrams: TotalValue;
  outboundPackages: TotalValue;
  netGrams: TotalValue;
}

function totalOf(points: TrendPoints, read: (point: TrendPoints[number]) => WorkbenchMetric): TotalValue {
  let sum = 0;
  let known = true;
  let reason: string | null = null;
  for (const point of points) {
    const metric = read(point);
    if (metric.value === null) {
      known = false;
      reason ??= metric.reason ?? text.trendUnknown;
      continue;
    }
    sum += metric.value;
  }
  return { value: known ? sum : null, reason: known ? null : reason };
}

/** 合计逐项独立：吨与包各自累计；净额只依赖入库吨与出库吨。 */
export function trendTotals(points: TrendPoints): TrendTotals {
  const inboundGrams = totalOf(points, (point) => point.inbound.grams);
  const inboundPackages = totalOf(points, (point) => point.inbound.packages);
  const outboundGrams = totalOf(points, (point) => point.outbound.grams);
  const outboundPackages = totalOf(points, (point) => point.outbound.packages);
  const netKnown = inboundGrams.value !== null && outboundGrams.value !== null;
  return {
    inboundGrams,
    inboundPackages,
    outboundGrams,
    outboundPackages,
    netGrams: {
      value: netKnown ? inboundGrams.value! - outboundGrams.value! : null,
      reason: netKnown ? null : (inboundGrams.reason ?? outboundGrams.reason),
    },
  };
}

export interface TrendModel {
  inspection: TrendInspection;
  totals: TrendTotals | null;
}

/** 日期集合不齐时隐藏合计；全零仍给合计，由趋势组件决定是否收窄展示。 */
export function trendModel(points: TrendPoints | null, asOf: string): TrendModel {
  const inspection = inspectTrend(points, asOf);
  return { inspection, totals: inspection.datesValid && points ? trendTotals(points) : null };
}

/* --------------------------------- 迷你线 --------------------------------- */

export type SparkStatus = 'line' | 'zero' | 'unknown';

export interface SparkPoint {
  x: number;
  y: number;
}

export interface SparklineModel {
  status: SparkStatus;
  path: string;
  segments: SparkPoint[][];
  dots: SparkPoint[];
}

function round(value: number): number {
  const rounded = Number(value.toFixed(2));
  return Object.is(rounded, -0) ? 0 : rounded;
}

/** Fritsch–Carlson 单调三次曲线：平滑但不越过相邻数据点（峰值不过冲）。 */
function monotonePath(points: SparkPoint[]): string {
  if (!points.length) return '';
  if (points.length === 1) return `M${points[0]!.x} ${points[0]!.y}`;
  const dx: number[] = [];
  const delta: number[] = [];
  for (let index = 0; index < points.length - 1; index += 1) {
    const width = points[index + 1]!.x - points[index]!.x;
    dx.push(width);
    delta.push(width === 0 ? 0 : (points[index + 1]!.y - points[index]!.y) / width);
  }
  const tangent = new Array<number>(points.length).fill(0);
  tangent[0] = delta[0] ?? 0;
  tangent[points.length - 1] = delta[delta.length - 1] ?? 0;
  for (let index = 1; index < points.length - 1; index += 1) {
    tangent[index] = ((delta[index - 1] ?? 0) + (delta[index] ?? 0)) / 2;
  }
  for (let index = 0; index < delta.length; index += 1) {
    const slope = delta[index]!;
    if (slope === 0) {
      tangent[index] = 0;
      tangent[index + 1] = 0;
      continue;
    }
    const alpha = tangent[index]! / slope;
    const beta = tangent[index + 1]! / slope;
    const norm = alpha * alpha + beta * beta;
    if (norm > 9) {
      const scale = 3 / Math.sqrt(norm);
      tangent[index] = scale * alpha * slope;
      tangent[index + 1] = scale * beta * slope;
    }
  }
  let path = `M${points[0]!.x} ${points[0]!.y}`;
  for (let index = 0; index < points.length - 1; index += 1) {
    const start = points[index]!;
    const end = points[index + 1]!;
    const control1 = { x: start.x + dx[index]! / 3, y: start.y + (tangent[index]! * dx[index]!) / 3 };
    const control2 = { x: end.x - dx[index]! / 3, y: end.y - (tangent[index + 1]! * dx[index]!) / 3 };
    path += ` C${round(control1.x)} ${round(control1.y)} ${round(control2.x)} ${round(control2.y)} ${end.x} ${end.y}`;
  }
  return path;
}

/**
 * 迷你线取同一响应 `trend14d` 的 14 个点：缺值断线、未知不补 0、全零不画线；
 * 负更正也落在框内（按 [min, max] 归一）。
 */
export function sparklineModel(
  values: ReadonlyArray<number | null>,
  height = viewLimits.sparkHeight,
  width = 100,
): SparklineModel {
  const known = values.filter((value): value is number => value !== null);
  if (!values.length || !known.length) return { status: 'unknown', path: '', segments: [], dots: [] };
  if (known.every((value) => value === 0)) return { status: 'zero', path: '', segments: [], dots: [] };
  const min = Math.min(0, ...known);
  const max = Math.max(...known);
  const range = max - min || 1;
  const step = width / Math.max(1, values.length - 1);
  const segments: SparkPoint[][] = [];
  const dots: SparkPoint[] = [];
  let current: SparkPoint[] = [];
  values.forEach((value, index) => {
    if (value === null) {
      if (current.length) segments.push(current);
      current = [];
      return;
    }
    const point = { x: round(index * step), y: round(height - 2 - ((value - min) / range) * (height - 4)) };
    current.push(point);
    dots.push(point);
  });
  if (current.length) segments.push(current);
  return {
    status: 'line',
    path: segments.map((segment) => monotonePath(segment)).filter(Boolean).join(' '),
    segments,
    dots,
  };
}

export { formatPackages };
