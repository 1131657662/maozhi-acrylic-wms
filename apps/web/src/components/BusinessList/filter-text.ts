import { documentExtraCopy } from '@wms/contracts';
import { billTypeText, knownStatus, postingText, statusText } from '@wms/contracts';

export const FILTER_DRAWER_WIDTH = 480;
export const filterText = {
  title: '高级筛选',
  applied: '已用筛选条件',
  clearAll: '清空全部',
  chipGroup: '已应用条件',
  remove: (label: string) => '移除' + label,
  vehiclePrefix: '输入车号前缀',
  deliveryPrefix: '输入随货单号前缀',
  accountHint: '输入完整账号',
  dateStart: '起',
  dateEnd: '止',
  inboundDate: '登记时间',
  outboundDate: '建单时间',
  /** 旧合并 keyword 条件在两页统一显示的 chip 文案（仅旧 URL/旧视图出现；UI 已无合并输入框）。 */
  keywordChip: '单号 / 柜号',
  inboundDocumentNo: '入库单号',
  outboundDocumentNo: '出库单号',
  inboundCreator: '登记人',
  outboundCreator: '建单人',
  rawStatus: '原始状态',
  trigger: '筛选',
  query: '查询',
  reset: '重置',
  groups: { document: '单据', product: '商品', party: '往来', other: '其他' },
  fields: {
    keyword: '单号',
    documentNo: '单号',
    owner: '货主',
    customer: '客户',
    warehouse: '仓库',
    vehicle: '车号',
    vehicleNo: '车号',
    containerNo: '柜号',
    deliveryNo: '随货单号',
    quickStatus: '快捷状态',
    productCodes: '商品编码',
    productMode: '匹配方式',
    status: '状态',
    statusMissing: '状态',
    stale: '扫码超时',
    history: '来源范围',
    postingState: '入账状态',
    billType: documentExtraCopy.billType,
    product: '商品',
    from: '开始日期',
    to: '结束日期',
  } as Record<string, string>,
  mode: { any: '任一商品', all: '全部商品' } as Record<string, string>,
};

export function filterValue(key: string, value: string, kind: 'inbound' | 'outbound'): string {
  if (key === 'productMode') return filterText.mode[value] ?? '待识别';
  if (key === 'postingState') return postingText[value as keyof typeof postingText] ?? '待识别';
  if (key === 'billType') return billTypeText(kind, value);
  if (key === 'statusMissing') return '未记录';
  if (key === 'stale') return value === 'true' ? '仅看已扫码超时' : '待识别';
  if (key === 'history') return value === 'live' ? '不含历史来源' : value === 'all' ? '含历史来源' : '待识别';
  if (key === 'quickStatus') {
    if (value === 'pending') return kind === 'outbound' ? '待发货' : statusText(value, kind);
    return knownStatus(value, kind) ? statusText(value, kind) : '待识别';
  }
  if (key === 'status') return knownStatus(value, kind) ? statusText(value, kind) : '待识别';
  if (key === 'from' || key === 'to') return value.slice(0, 10);
  return value;
}
