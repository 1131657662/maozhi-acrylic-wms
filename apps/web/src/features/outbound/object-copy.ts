import { tonnes } from '@wms/contracts';

export const objectCopy = {
  title: '出库详情',
  back: '返回出库列表',
  raw: '原始状态',
  progress: '出库状态',
  history: '历史单据',
  voided: '已作废',
  facts: '关键信息',
  customer: '客户',
  owner: '货主',
  warehouse: '仓库',
  date: '业务日期',
  plate: '车牌',
  items: '商品明细',
  actions: '单据操作',
  metadata: '单据信息',
  total: '计划合计（不扣库）',
  hint: '计划不扣库，确认本次实发后计入库存。',
  posted: '本单已发清，可按资格核对更正或撤销。',
  terminal: '单据已终结，可查阅发货和操作记录。',
  multiTripDateHint: '该出库单有多个趟次，整单业务日期更正不可用；请在已确认趟次上按趟更正。',
  balance: (label: string, packs: number, grams: number) => `${label} ${packs} 包 · ${tonnes(grams)} 吨`,
};
export const progressLabels = new Map([
  ['open', '待发货'],
  ['partially_shipped', '部分已发'],
  ['confirmed', '已发清'],
  ['short_closed', '已终结'],
  ['voided', '未出库'],
]);
