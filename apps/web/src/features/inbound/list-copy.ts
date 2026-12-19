import { postingText } from '@wms/contracts';

export const inboundListCopy = {
  guidance: '包数、总重量独立记录；创建后待确认，确认入账后才计入库存',
  closeGuidance: '关闭入库提示',
  pageTotals: (packages: number, weight: string) => `本页 ${packages} 包 · ${weight} 吨`,
  pendingTotals: '—',
  selection: (count: number) => (count ? `已选 ${count} 条` : '已选 0 条，切换筛选会清空选中'),
  statusChips: '入库状态快捷筛选',
  historyBadge: '历史',
  empty: '暂无匹配单据',
  resetFilters: '重置筛选',
  confirm: '去确认',
  confirmRegion: '入库核对区',
  more: '更多 ▾',
  print: '打印',
  correct: '数量更正',
  documentNo: '入库单号',
  documentNoHint: '支持部分入库单号',
  documentNoSearch: '搜索入库单号',
  containerHint: '支持部分柜号',
  containerSearch: '搜索柜号',
  createdAt: '登记时间',
  owner: '货主',
  ownerHint: '名称',
  posting: '入账状态',
  allPosting: '全部入账状态',
  legacy: '历史记录（只读）',
  missingVehicle: '未记录车号',
  statusTabs: '入库状态筛选',
  summaryAll: '全量',
  summaryUnavailable: '汇总数据暂时不可用',
  previewTitle: '快速预览',
  previewLines: '商品明细',
  previewDetail: '打开完整详情',
  previewConfirm: '去核对入账',
  previewClose: '关闭预览',
};
export const postingOptions = Object.entries(postingText).map(([value, label]) => ({
  value,
  label: value === 'legacy' ? inboundListCopy.legacy : label,
}));
export const confirmationAnchor = 'receipt-confirmation';

export const inboundStatusChoices = [
  { value: '', posting: '', label: '全部' },
  { value: 'pending', posting: 'pending', label: '待确认入账' },
  { value: 'confirmed', posting: 'confirmed', label: '已入账' },
  { value: 'voided', posting: 'voided', label: '已作废' },
  { value: 'cancelled', posting: 'reversed', label: '已撤销' },
];
