import { AppError } from '../../shared/errors.ts';
export function addExact(...values: number[]): number {
  let sum = 0n;
  for (const value of values) {
    if (!Number.isSafeInteger(value))
      throw new AppError('REPORT_PRECISION', '所选范围的数值过大，无法准确计算。请缩短查询日期范围后再试。', 422);
    sum += BigInt(value);
  }
  const result = Number(sum);
  if (!Number.isSafeInteger(result))
    throw new AppError('REPORT_PRECISION', '所选范围的合计数值过大，无法准确计算。请缩短查询日期范围后再试。', 422);
  return result;
}
