import type { StockAsOf } from '@wms/contracts';

/**
 * P20（N08/P20-24）：截止 `cellsMeta` 三态分示（不静默删除、不用同标签/空态冒充）：
 * - absentCells：合法库存主数据身份但当前库存数据集无该身份（无库存/已失效）→ 阻断导出；
 * - outOfScopeCells：合法且存在但被当前筛选/权限/层/日期/关账排除（筛选外/不可见）→ 与失效分示并需显式处理；
 * - noBalanceCells：身份存在但截止日无余额 → 仅提示，结果仍可导出实际命中行。
 */
export interface AsOfCellsState {
  hasMeta: boolean;
  requested: number;
  matched: number;
  absent: number;
  noBalance: number;
  outOfScope: number;
  /** 导出必须阻断：失效或筛选外组合未被静默忽略。 */
  blocked: boolean;
}

export function asOfCellsState(meta: StockAsOf['cellsMeta'] | undefined | null): AsOfCellsState {
  if (!meta) {
    return {
      hasMeta: false,
      requested: 0,
      matched: 0,
      absent: 0,
      noBalance: 0,
      outOfScope: 0,
      blocked: false,
    };
  }
  const absent = meta.absentCells.length;
  const noBalance = meta.noBalanceCells.length;
  const outOfScope = meta.outOfScopeCells?.length ?? 0;
  return {
    hasMeta: true,
    requested: meta.requested,
    matched: meta.matched,
    absent,
    noBalance,
    outOfScope,
    blocked: absent > 0 || outOfScope > 0,
  };
}
