export const reportPageCopy = {
  stockSummaryBasis:
    '期初 + 有效入库 − 有效出库 ± 调整/其他库存变动 = 期末，差额为期末与计算值的差。按货主、仓库、商品分组时单数按业务单号去重。',
  detailsToSummary: '查看对应收发存汇总',
  summaryToDetails: '查看对应出入库明细',
  expandReconciliation: '展开对账明细',
  collapseReconciliation: '收起对账明细',
  stockLedgerBasis:
    '每笔库存变动的变动前、变动后与依据来自同一时点的库存流水；本页只读，不在此调整库存或确认单据。',
  ledgerDoubleClickHint: '双击行查看变动依据',
  agingBasis:
    '截至截止日按先进先出计算剩余库存的存放天数；五档与不可归龄合计等于截止库存，未知年龄不推测、不补 0。',
  turnoverBasis:
    '按净出库吨数 ÷ 完整日逐日日终平均库存计算；调整与盘点回写计入日终余额，但不计入净出库分子。不足 2 个完整月不画趋势。',
  countVarianceBasis:
    '数据来自现有库存盘点与循环盘点，排除已作废，保留进行中与已确认；盘点日期取盘点开始日/业务日（上海自然日）。本页只读，不在此调整、复核或作废。',
  varianceScopeDiff: '只看有差异',
  varianceScopeAll: '全部盘点行',
  varianceDirectionAll: '全部差异',
  varianceDirectionSurplus: '盘盈',
  varianceDirectionShortage: '盘亏',
  varianceAccuracy: '盘点准确率',
  varianceAccuracyReason: '当前筛选范围没有盘点行，准确率不显示为 0% 或 100%',
  varianceAccuracyDenominator: '分母为当前筛选范围全部盘点行（含未盘行），有差异行只计差异非 0 的行。',
  varianceDetailMissing: '盘点单详情不可用',
  turnoverStatusNormal: '正常',
  turnoverStatusNoOutbound: '无出库',
  turnoverStatusNotApplicable: '不适用',
  turnoverStatusUnverifiable: '不可验证',
} as const;
