import { postingText } from '@wms/contracts';

export const inboundListCopy = {
  statusChips: '入库状态快捷筛选',
  historyBadge: '历史',
  empty: '暂无匹配单据',
  resetFilters: '重置筛选',
  confirm: '去确认',
  confirmRegion: '入库核对区',
  more: '更多 ▾',
  print: '打印',
  correct: '数量更正',
  keyword: '入库单号',
  keywordHint: '支持部分单号',
  keywordSearch: '搜索入库单',
  createdAt: '登记时间',
  supplier: '供应商',
  supplierHint: '名称或编码',
  posting: '入账状态',
  allPosting: '全部入账状态',
  legacy: '历史记录（只读）',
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
