import { workbenchCopy } from '@wms/contracts';

/**
 * 工作台页面级文案。只覆盖页面新增/调整的短句；`workbenchCopy` 的契约键保持原样，
 * `basis` 长句移入 ⓘ 提示，不再作为数据行主文案。
 */
export const text = {
  ...workbenchCopy,
  info: '统计说明',
  // 数字带（P13.4）
  compare: '较昨日',
  noStocktake: '当前没有进行中的盘点',
  statusUnknown: '状态待核实',
  quantityUnknown: '数量待核实',
  sparkZero: '近 14 天无收发',
  openInbound: '按今日入账时间统计，点击查看入库记录。',
  openOutbound: '按今日入账时间统计，点击查看出库记录。',
  openPending: '待确认入库与未完成出库合计，点击查看待办。',
  openStocktake: '当前进行中的盘点单数，点击查看盘点。',
  // 单据队列（P13.5）
  allFilter: '全部',
  stocktakeType: '盘点',
  scanEnd: '距扫码结束',
  stocktakeDataTime: '盘点数据时间',
  createdDays: (days: number) => `建单已 ${days} 天`,
  lockedHours: (hours: string) => `已锁仓 ${hours}`,
  queueShown: (shown: number) => `本页展示 ${shown} 张`,
  queueViewAll: '查看全部',
  queueViewAllCount: (count: number) => `查看全部 ${formatPackages(count)} 张`,
  queueInList: '在列表中查看',
  backToAll: '返回全部待办',
  noCategory: (label: string) => `当前没有${label}单`,
  queueEmptyAll: '今天没有待处理事项',
  queueLimitedCategory: (label: string, count: number) =>
    `本页未返回${label}明细，${label}共 ${formatPackages(count)} 张`,
  queueLimitedCategoryUnknown: (label: string) => `本页未返回${label}明细，数量待核实`,
  queueLimitedAll: (count: number) => `本页未返回待办明细，共 ${formatPackages(count)} 张`,
  queueLimitedAllUnknown: '本页未返回待办明细',
  // 趋势（P13.6）
  trendIncomplete: (present: number, total: number) => `近 14 天日期数据不完整（${present}/${total} 天）`,
  trendDateMismatch: (extraDays: number, duplicateDays: number) => {
    const parts: string[] = [];
    if (extraDays > 0) parts.push(`多 ${extraDays} 天`);
    if (duplicateDays > 0) parts.push(`重复 ${duplicateDays} 天`);
    return `近 14 天日期集合不一致（${parts.join('、')}）`;
  },
  trendZero: '14 天各日收发量均为 0',
  trendMissing: (parts: string[]) => `近 14 天有 ${parts.join('、')}数量待核实`,
  trendViewReports: '查看报表',
  dailyNoRows: '未返回逐日明细',
  dailyDate: '日期',
  dailyInboundTonnes: '入库（吨）',
  dailyInboundPackages: '入库（包）',
  dailyOutboundTonnes: '出库（吨）',
  dailyOutboundPackages: '出库（包）',
  dailyNetTonnes: '净额（吨）',
  // 快捷入口 / 最近操作 / 折叠带（P13.7）
  emptyOperations: '暂无作业记录',
  emptySystem: '暂无系统记录',
  recentFooter: (shown: number, total: number) => `显示 ${shown} 条，共 ${total} 条`,
  evidenceBand: '车号、目录与交接',
  partialUnavailable: '部分数据不可用',
  conflictAttempts: (count: number) => `已记录冲突尝试 ${formatPackages(count)} 条`,
  handoffNote: '仅展示已登记证据；扫码不参与库存计算。',
  loadFailed: '数据未能加载',
  // 保留给最近操作/快捷入口/车号的旧短句；摘要条已删除。
  emptyRecent: workbenchCopy.noRecent,
  all: '查看全部',
  allCount: (count: number) => `查看全部 ${count.toLocaleString('zh-CN')}`,
  operations: '作业',
  system: '系统',
  total: '合计',
  net: '净额',
  daily: '每日明细',
  shown: (shown: number, count: number) => `已显示 ${shown} 条，共 ${count} 条`,
  basisShort: '含实桶合计',
  viewOutboundList: '查看出库列表',
  goRegisterInbound: '去登记入库',
  goStartStocktake: '去开始盘点',
  shortcutsUnavailable: '快捷入口暂不可用',
  vehiclesAll: '查看全部',
  vehicleLimitNote: '仅列今日最近 10 条；完整清单在出入库列表按车号查。',
  sparkInbound: '近14天入库',
  sparkOutbound: '近14天出库',
  sparkEmpty: '暂无',
  trendSummary: '14 天合计',
  trendUnknown: '14 天汇总依据不足',
  countUnknown: '数量待核实',
  retry: workbenchCopy.retry,
} as const;

export const paths = {
  todos: '/#workbench-todos',
  pending: '/inbound?postingState=pending&history=live',
  pendingOutbound: '/outbound?quickStatus=pending',
  stale: '/outbound?quickStatus=pending&stale=true',
  counting: '/stocktakes?status=counting',
  outbound: '/outbound',
  audit: '/audit',
  registerInbound: '/inbound/new',
  startStocktake: '/stocktakes/new',
} as const;

export const viewLimits = {
  regularTodos: 3,
  activity: 5,
  vehicleChips: 6,
  trendHeight: 220,
  sparkHeight: 22,
  kpiMinHeight: 108,
  yTicks: 4,
  smallTonnes: 0.01,
  gramsPerTonne: 1_000_000,
} as const;

/**
 * 吨位唯一格式化入口：2 位小数；非零且绝对值小于 0.01 吨（含负更正）用 4 位，
 * 避免把负更正读成 `-0.00`（P13-6/P13-7）。
 */
export function formatTonnes(grams: number | null | undefined): string {
  if (grams === null || grams === undefined) return text.unknown;
  const tonnes = grams / viewLimits.gramsPerTonne;
  const small = tonnes !== 0 && Math.abs(tonnes) < viewLimits.smallTonnes;
  return tonnes.toFixed(small ? 4 : 2);
}

/** 包数唯一格式化入口：千分位；未知返回「—」。 */
export function formatPackages(value: number | null | undefined): string {
  if (value === null || value === undefined) return text.unknown;
  return value.toLocaleString('zh-CN');
}

/** 环比百分数：保留至多 1 位小数。 */
export function formatPercent(value: number): string {
  const rounded = Math.round(value * 10) / 10;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
}

/** 兼容旧调用点；与 `formatTonnes` 是同一套口径，P13-3 收口时统一改名。 */
export const kpiTonnes = formatTonnes;
