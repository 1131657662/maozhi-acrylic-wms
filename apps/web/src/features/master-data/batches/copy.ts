import { batchGradeSuggestions } from '@wms/contracts';

/**
 * 批次子视图文案（P2_SPEC §3.3 / §3.6）：中文集中在这里，页面不散落硬编码；
 * 等级只作建议占位，批次档案不存等级、不写单据行（P3-3）。
 */
export const batchCopy = {
  productView: '商品',
  batchView: '批次',
  newBatch: '新增批次',
  newBatchTitle: '新增批次',
  batchName: '商品',
  batchNo: '批号',
  productionDate: '生产日期',
  productionFrom: '生产日期起',
  productionTo: '生产日期止',
  originPlace: '产地',
  grade: '等级',
  gradePlaceholder: '—',
  gradeHint: `等级随入库/出库单据行维护（P3-3），批次档案只提供建议值：${batchGradeSuggestions.join(' / ')}`,
  empty: '该货主下暂无批次',
  batchSaved: '批次已保存',
  batchNoRequired: '请填写批号',
  ownerRequired: '请选择货主',
  productRequired: '请选择商品',
  ownerLocked: '批次建档后所属货主不可修改',
  productLocked: '批次建档后所属商品不可修改',
  productKeyword: '商品品名或规格',
  confirmDisable: '确认停用该批次？',
  confirmEnable: '确认启用该批次？',
  productionFuture: '生产日期晚于今天：仅提示，不阻断保存。',
  filteredProduct: '按商品筛选：',
  clearProductFilter: '清除商品筛选',
  clearFilter: '清除筛选',
  productViewHint: '批次档案只维护批号/生产日期/产地/状态；单据行批次与等级属 P3-3。',
} as const;
