export const REPORT_MONTHLY_MONTHS = 12;
export const REPORT_TURNOVER_MONTHS = 6;
const DAY_MS = 86400000;
function dates() {
  const today = new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Shanghai' });
  const yesterday = new Date(Date.parse(today + 'T00:00:00Z') - DAY_MS).toISOString().slice(0, 10);
  const monthStart = today.slice(0, 7) + '-01';
  const previousMonthEnd = new Date(Date.parse(monthStart + 'T00:00:00Z') - DAY_MS).toISOString().slice(0, 10);
  return {
    today,
    yesterday,
    monthStart,
    previousMonthStart: previousMonthEnd.slice(0, 7) + '-01',
    previousMonthEnd,
  };
}
function monthsStart(today: string, count: number) {
  const month = new Date(today.slice(0, 7) + '-01T00:00:00Z');
  month.setUTCMonth(month.getUTCMonth() - count + 1);
  return month.toISOString().slice(0, 10);
}
/** 出入库明细默认本月（本月 1 日至今天）；P18 不因样本为空自动切到上月。 */
export function reportDefaults(kind?: 'monthly') {
  const { today, monthStart } = dates();
  return {
    basis: 'posted',
    fromDay: kind === 'monthly' ? monthsStart(today, REPORT_MONTHLY_MONTHS) : monthStart,
    toDay: today,
  };
}
/** P18 收发存汇总默认上一个完整月；同时显式传趋势窗口 12 个月与有变动优先排序所需默认参数。 */
export function stockSummaryDefaults() {
  const { previousMonthStart, previousMonthEnd } = dates();
  return {
    basis: 'posted',
    fromDay: previousMonthStart,
    toDay: previousMonthEnd,
    groupBy: 'product',
    activity: 'all',
    trendMonths: String(REPORT_MONTHLY_MONTHS),
  };
}
/** 库存流水默认近 12 个月：与界面「近 12 个月」一致，并收在流水接口 367 天上限内。 */
export function stockLedgerDefaults() {
  const { today } = dates();
  return {
    fromDay: new Date(Date.parse(today + 'T00:00:00Z') - 365 * DAY_MS).toISOString().slice(0, 10),
    toDay: today,
  };
}
/** 盘点差异默认当月（含今天）；盘点单按快照日/业务日归期，今天可能已有盘点行。 */
export function countVarianceDefaults() {
  const { today, monthStart } = dates();
  return { fromDay: monthStart, toDay: today, scope: 'diff', direction: 'all' };
}
export function derivedReportDefaults(): { scope: string; basis: string; fromDay: string; toDay: string };
export function derivedReportDefaults(aging: true): {
  scope: string;
  basis: string;
  fromDay: string;
  toDay: string;
  cutoffDay: string;
};
export function derivedReportDefaults(aging = false) {
  const { today, yesterday, monthStart } = dates();
  return {
    scope: 'inventory',
    basis: 'posted',
    fromDay: aging ? monthStart : monthsStart(today, REPORT_TURNOVER_MONTHS),
    toDay: aging && yesterday < monthStart ? today : yesterday,
    ...(aging ? { cutoffDay: today } : {}),
  };
}
/** 上一完整月的闭区间；明细空态「查看上月」与预设 `previous` 共用。 */
export function previousMonthRange(): [string, string] {
  const { previousMonthStart, previousMonthEnd } = dates();
  return [previousMonthStart, previousMonthEnd];
}
export function dateRangeFor(preset: string, custom: unknown): [string, string] | null {
  const { today, yesterday, monthStart } = dates();
  if (preset === 'today') return [today, today];
  if (preset === 'yesterday') return [yesterday, yesterday];
  if (preset === 'thisMonth') return [monthStart, today];
  if (preset === 'recent30')
    return [new Date(Date.parse(today + 'T00:00:00Z') - 29 * DAY_MS).toISOString().slice(0, 10), today];
  if (preset === 'recent12') return [monthsStart(today, REPORT_MONTHLY_MONTHS), today];
  if (preset === 'recent6') return [monthsStart(today, REPORT_TURNOVER_MONTHS), yesterday];
  if (preset === 'current') return [monthStart, yesterday < monthStart ? today : yesterday];
  if (preset === 'previous') {
    const lastDay = new Date(Date.parse(monthStart + 'T00:00:00Z') - DAY_MS).toISOString().slice(0, 10);
    return [lastDay.slice(0, 7) + '-01', lastDay];
  }
  if (preset === '30days')
    return [new Date(Date.parse(yesterday + 'T00:00:00Z') - 29 * DAY_MS).toISOString().slice(0, 10), yesterday];
  return Array.isArray(custom) && custom.length === 2 ? [String(custom[0]), String(custom[1])] : null;
}
/** 用当前 URL 的日期反推预设值；匹配不到时返回自定义。 */
export function presetOfRange(options: string[], fromDay?: string, toDay?: string): string {
  if (!fromDay || !toDay) return 'custom';
  for (const value of options) {
    const range = dateRangeFor(value, undefined);
    if (range && range[0] === fromDay && range[1] === toDay) return value;
  }
  return 'custom';
}
