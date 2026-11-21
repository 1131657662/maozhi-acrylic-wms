import { SNAPSHOT_MISSING_TEXT } from '@wms/contracts';

export const detailCopy = {
  title: '入库单详情',
  historyTitle: '历史单据 · 仅供查阅',
  historyHint: '保留原始状态和库存，不在此重复确认入账。',
  postedTitle: '已确认入库',
  pendingTitle: '待确认 · 尚未计入库存',
  pendingImpact: (warehouse: string, packages: number, weight: string) =>
    `核对实物后确认，将向 ${warehouse} 增加 ${packages} 包、${weight} 吨；确认与流水同时入账。`,
  back: '返回入库记录',
  loading: '正在加载入库单',
  forbidden: '当前账号无权查看此入库单',
  retry: '重试',
  rawStatus: '原始状态',
  posting: '入账状态',
  info: '入库信息',
  partyGroup: '供应商与仓库',
  transportGroup: '运输',
  contactGroup: '往来联系',
  registrationGroup: '登记信息',
  correctionTitle: '更正记录与当前有效数量',
  emptyCorrections: '无更正记录',
  supplier: '供应商',
  warehouse: '仓库',
  date: '业务日期',
  deliveryNo: '随货单号',
  vehicleNo: '车号',
  memo: '备注',
  sender: '送货人',
  phone: '电话',
  address: '地址',
  creator: '登记人',
  createdAt: '登记时间',
  missing: '未记录',
  model: '型号',
  weight: '总重量（吨）',
  totals: '单据核对合计',
  rows: '明细行数',
  packages: '总包数',
  tonnes: '总吨数',
  linesTitle: (count: number) => `商品明细 · ${count} 行`,
};

export function detailValue(value?: string | null) {
  return !value?.trim() || value === SNAPSHOT_MISSING_TEXT ? detailCopy.missing : value;
}
