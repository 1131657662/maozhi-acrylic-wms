export const reportPageCopy = {
  stockSummaryBasis:
    '期初 + 有效入库 − 有效出库 ± 调整/其他库存变动 = 期末，差额为期末与计算值的差。按货主、仓库、商品分组时单数按业务单号去重。',
  detailsToSummary: '查看对应收发存汇总',
  summaryToDetails: '查看对应出入库明细',
  stockLedgerBasis:
    '每笔库存变动的变动前、变动后与依据来自同一时点的库存流水；本页只读，不在此调整库存或确认单据。',
  agingBasis:
    '截至截止日按先进先出计算剩余库存的存放天数；五档与不可归龄合计等于截止库存，未知年龄不推测、不补 0。',
} as const;
