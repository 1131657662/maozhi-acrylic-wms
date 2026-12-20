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
  // P15-RV-01：出库摘要与预览对齐，补收货人（空值按 outboundListCopy.missing 口径）。
  receiver: '收货人',
  warehouse: '仓库',
  date: '业务日期',
  // R1/F10：有效业务日期与原始业务日期并存展示，原值只在两者不同时标注。
  originalDate: '原业务日期',
  originalDateValue: (date: string) => `原业务日期 ${date}`,
  noDate: '未记录',
  plate: '车号',
  container: '柜号',
  planContainer: '计划柜号',
  items: '商品明细',
  actions: '单据操作',
  metadata: '单据信息',
  fieldCount: (count: number) => `${count} 项`,
  // P15-D：有效量读取失败不显示 0，改为「暂不可核验」+ 重试（与 P15-A 同源口径）。
  unverified: '暂不可核验',
  unverifiedHint: '有效数量暂不可核验：发货数据读取失败，请重试后再判断能否继续发货。',
  tripsUnverifiedHint: '车号/柜号趟次摘要暂不可核验：趟次读取失败，请重试后再确认发货。',
  retry: '重试',
  // P15-D：消除整单歧义——completedAt 是整单完成时间（operation_log outbound.complete / confirm）。
  completeTime: '整单完成时间',
  tripShippedAt: '本趟发货时间',
  total: '计划合计（不扣库）',
  hint: '计划不扣库，确认本次实发后计入库存。',
  posted: '本单已发清，可按资格核对更正或撤销。',
  terminal: '单据已终结，可查阅发货和操作记录。',
  multiTripDateHint: '该出库单有多个趟次，整单业务日期更正不可用；请在已确认趟次上按趟更正；各趟业务日期以趟次记录和发货记录为准。',
  multiTripDateNote: '多趟订单的整单业务日期以已确认趟次为准；各趟业务日期以趟次记录和发货记录为准。',
  balance: (label: string, packs: number, grams: number) => `${label} ${packs} 包 · ${tonnes(grams)} 吨`,
};
export const progressLabels = new Map([
  ['open', '待发货'],
  ['partially_shipped', '部分已发'],
  ['confirmed', '已发清'],
  ['short_closed', '已终结'],
  ['voided', '未出库'],
]);
