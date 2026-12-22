import { stocktakeCopy } from '@wms/contracts';

/** 盘点页件重桶层（P3-3b2b-1）专用文案；聚合层沿用现有 businessCopy / stocktakeCopy。 */
export const stocktakeBucketCopy = {
  scope: '按批号、等级和单件重量分别统计已入账件数。',
  detailTitle: '盘点开始时的件重库存',
  progressUnit: '条',
  linesTitle: '按件重盘点明细 · 差异 = 实盘件数 − 系统件数',
  columns: {
    product: '商品',
    model: '型号',
    batchNo: stocktakeCopy.batchNo,
    grade: stocktakeCopy.grade,
    pieceWeight: stocktakeCopy.pieceWeight,
    systemPieces: '系统件数',
    actualPieces: stocktakeCopy.actualPieces,
    deltaPieces: stocktakeCopy.deltaPieces,
    tonnes: '折吨（只读）',
  },
  unbatched: '未分批',
  ungraded: '未分级',
  missing: '—',
  unrecorded: '未录',
  ownerLine: (name: string) => `货主：${name}`,
  summary: (buckets: number, pieces: number, weightGrams: number) =>
    `${stocktakeCopy.bucketSummaryGain}/${stocktakeCopy.bucketSummaryLoss} ${buckets} 条 / ${signedTonnes(weightGrams)} 吨 / ${signed(pieces)} 件`,
  postSummary: (buckets: number, pieces: number, weightGrams: number) =>
    `差异 ${buckets} 条：${signedTonnes(weightGrams)} 吨 / ${signed(pieces)} 件`,
  postDescription: (recorded: number, total: number) =>
    `已录 ${recorded}/${total} 条。差异始终按盘点开始时的件重库存件数计算；件数与折吨分别核对。零差异也需人工完成，不写零变化流水。`,
  bucketKeyTitle: '本次清点的货物（不可修改）',
  currentSaved: '当前已保存',
  noReading: '未录入',
  readingTitle: (name: string) => `实盘录入 · ${name}`,
  readingHint: '只需填写实盘件数（整数且不小于 0）；货主、批号、等级与单件重量由盘点开始时记录决定。',
  systemPieces: '系统件数',
  piecesLabel: '实盘件数',
} as const;

export function signed(value: number): string {
  return `${value > 0 ? '+' : ''}${value}`;
}

/** 与循环盘点/净差异口径一致：正数显示 +，负数/零保持数值，吨始终四位小数。 */
export function signedTonnes(grams: number): string {
  const text = (grams / 1_000_000).toFixed(4);
  return grams > 0 ? `+${text}` : text;
}
