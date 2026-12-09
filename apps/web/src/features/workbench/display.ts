import { workbenchCopy } from '@wms/contracts';

/**
 * P7-1 工作台页面级文案。只覆盖页面新增/调整的短句；`workbenchCopy` 的契约键保持原样，
 * `basis` 长句移入 ⓘ 提示，不再作为数据行主文案。
 */
export const text = {
  ...workbenchCopy,
  description: '今天该干什么：先看今日收发，再处理待办；30 秒自动刷新。',
  emptyGroup: '暂无待处理',
  emptyRecent: workbenchCopy.noRecent,
  all: '查看全部',
  allCount: (count: number) => `查看全部 ${count.toLocaleString('zh-CN')}`,
  operations: '作业',
  system: '系统',
  total: '合计',
  net: '净额',
  daily: '每日明细',
  info: '统计说明',
  openInbound: '按今日入账时间统计，点击查看入库记录。',
  openOutbound: '按今日入账时间统计，点击查看出库记录。',
  openPending:
    '待确认入库与未完成出库合计；点击卡片查看下方待办（同时列出待确认入库与待发货出库），也可分别从入库/出库行打开对应列表。',
  openStocktake: '当前进行中的盘点单数，点击查看进行中盘点。',
  shown: (shown: number, count: number) => `已显示 ${shown} 条，共 ${count} 条`,
  summary: '今天先处理',
  summaryClear: '今天没有待处理事项',
  summaryUnknown: '待办数量暂不可用',
  basisShort: '含实桶合计',
  noHistoryCompare: '无历史数据，不计算环比',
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
  sparkHeight: 32,
  yTicks: 4,
  smallTonnes: 0.01,
  gramsPerTonne: 1_000_000,
} as const;

export function kpiTonnes(grams: number) {
  const tonnes = grams / viewLimits.gramsPerTonne;
  return tonnes.toFixed(tonnes > 0 && tonnes < viewLimits.smallTonnes ? 4 : 2);
}
