import { AppError } from '../../shared/errors.ts';

/**
 * P19（`P19_SPEC` §4.7 / STOCKTAKE_SPEC §11）：盘点重量建议与来源校验。
 * 建议公式：快照吨数 ÷ 快照包数 × 实盘包数 → 先按整数克四舍五入，再四舍五入到 100 克（0.0001 吨）。
 * 该函数只做纯计算；不写库、不读快照。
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
  // BigInt 精确计算并按正数半入（half-up），避免浮点误差改变 100 克边界。
  const numerator = BigInt(snapshotWeightGrams) * BigInt(actualPackages);
  const denominator = BigInt(snapshotPackages);
  const grams = (numerator * 2n + denominator) / (2n * denominator);
  const rounded = ((grams + 50n) / 100n) * 100n;
  const value = Number(rounded);
  return Number.isSafeInteger(value) ? value : null;
}

export interface EstimatedWeightValidationInput {
  snapshotWeightGrams: number;
  snapshotPackages: number;
  actualPackages: number;
  actualWeightGrams: number;
  /** 盲盘未揭示：不得使用估算来源（不泄露系统均重/建议）。 */
  blindHidden?: boolean;
}

/** 显式 `weightSource=estimated` 时校验：未揭示盲盘拒绝；必须与服务端按快照公式重算的值一致。 */
export function validateEstimatedWeight(input: EstimatedWeightValidationInput): void {
  if (input.blindHidden)
    throw new AppError(
      'STOCKTAKE_WEIGHT_SOURCE_INVALID',
      '盲盘未揭示不能使用估算重量来源，请手工填写吨数',
      422,
    );
  const expected = estimatedWeightGrams(
    input.snapshotWeightGrams,
    input.snapshotPackages,
    input.actualPackages,
  );
  if (expected === null)
    throw new AppError(
      'STOCKTAKE_WEIGHT_SOURCE_INVALID',
      '系统包数为 0（或数据超出范围）不能按比例折算，请手工填写吨数',
      422,
    );
  if (input.actualWeightGrams !== expected)
    throw new AppError(
      'STOCKTAKE_WEIGHT_SOURCE_INVALID',
      '估算吨数必须与系统按盘点开始时的包数比例折算结果一致；手工填写请选择手工来源',
      422,
    );
}
