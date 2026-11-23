import { workbenchCopy } from '@wms/contracts';
export const text = {
  ...workbenchCopy,
  emptyGroup: '暂无',
  all: '查看全部',
  operations: '作业',
  system: '系统',
  total: '合计',
  daily: '每日明细',
  info: '统计说明',
  openInbound: '按今日入账时间统计，点击查看入库记录。',
  openOutbound: '按今日入账时间统计，点击查看出库记录。',
  openPending:
    '待确认入库与未完成出库合计，点击卡片打开待确认入库。M 含计划中、部分发货与历史兼容状态，点击只打开计划中。',
  openStocktake: '当前进行中的盘点单数，点击查看进行中盘点。',
  shown: (shown: number, count: number) => `已展示 ${shown} 条，共 ${count} 条`,
};
export const paths = {
  pending: '/inbound?postingState=pending',
  planning: '/outbound?status=open',
  counting: '/stocktakes?status=counting',
};
export const viewLimits = {
  regularTodos: 2,
  activity: 5,
  trendHeight: 280,
  yTicks: 4,
  smallTonnes: 0.01,
  gramsPerTonne: 1_000_000,
} as const;
export function kpiTonnes(grams: number) {
  const tonnes = grams / viewLimits.gramsPerTonne;
  return tonnes.toFixed(tonnes > 0 && tonnes < viewLimits.smallTonnes ? 4 : 2);
}
