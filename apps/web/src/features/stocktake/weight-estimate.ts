import type { WeightSource } from '@wms/contracts';

/**
 * P19（`P19_SPEC` §4.7）：盘点重量建议的客户端纯计算，必须与服务端
 * `apps/api/src/features/stocktake/weight-source.ts` 完全一致：
 * 快照吨数 ÷ 快照包数 × 实盘包数 → 整数克（四舍五入）→ 四舍五入到 100 克。
 * 用 BigInt 避免浮点误差改变 100 克边界；服务端会重新校验后落库。
 */
export function estimatedWeightGrams(
  snapshotWeightGrams: number,
  snapshotPackages: number,
  actualPackages: number,
): number | null {
  if (
    !Number.isSafeInteger(snapshotWeightGrams) ||
    !Number.isSafeInteger(snapshotPackages) ||
    !Number.isSafeInteger(actualPackages)
  )
    return null;
  if (snapshotPackages <= 0 || actualPackages < 0) return null;
  // 用 BigInt() 构造器而非 `2n` 字面量：Web 构建目标不支持大整数字面量，但浏览器支持 BigInt。
  const two = BigInt(2);
  const fifty = BigInt(50);
  const hundred = BigInt(100);
  const numerator = BigInt(snapshotWeightGrams) * BigInt(actualPackages);
  const denominator = BigInt(snapshotPackages);
  const grams = (numerator * two + denominator) / (two * denominator);
  const rounded = ((grams + fifty) / hundred) * hundred;
  const value = Number(rounded);
  return Number.isSafeInteger(value) ? value : null;
}

/**
 * 读数抽屉的重量来源状态：`auto` = 新建明盘行、尚未被手工改动，随包数实时建议；
 * `estimated` = 显式「恢复默认」后按建议维护；`manual` = 手工填写/历史值/盲盘/零账面。
 */
export type WeightMode = 'auto' | 'estimated' | 'manual';

/**
 * 提交给服务端的 `weightSource`：
 * - 新建/恢复后的建议值 → estimated（服务端会按快照公式复验）；
 * - 重开已存值且未改动 → 保留原来源（历史 NULL 按 manual）；
 * - 手工改动/盲盘/零账面 → manual。
 */
export function submitWeightSource(
  mode: WeightMode,
  touched: boolean,
  savedSource: WeightSource | null | undefined,
): WeightSource {
  if (mode !== 'manual') return 'estimated';
  if (!touched && savedSource === 'estimated') return 'estimated';
  return 'manual';
}
