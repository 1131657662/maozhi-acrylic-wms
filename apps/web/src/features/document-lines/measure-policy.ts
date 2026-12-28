/**
 * P13-WX D3 单据行批次/等级联动策略（与界面解耦，供 Web 单测直接验证）。
 * - 入库/默认（allowGradeWithoutBatch=false）：等级依附批次——未选批次时等级禁用，切换/清空批次清空等级。
 * - 出库计划行（allowGradeWithoutBatch=true）：批次留空=批次不限，可仅指定等级；选/切批次不清空等级。
 */
export function gradeFieldEnabled(
  allowGradeWithoutBatch: boolean | undefined,
  batchId: string | null | undefined,
): boolean {
  return Boolean(allowGradeWithoutBatch) || Boolean(batchId);
}

/** 批次变化时是否清空等级：仅“等级依附批次”的行（入库）在切换/清空批次时清空。 */
export function shouldClearGradeOnBatchChange(
  allowGradeWithoutBatch: boolean | undefined,
  previous: string | null | undefined,
  batchId: string | null | undefined,
): boolean {
  if (previous === batchId) return false;
  if (allowGradeWithoutBatch) return false;
  // 首次从「无批次」到「有批次」是 hydrate（模板复制/编辑回填或用户首次选批），保留原等级。
  if (previous === undefined && batchId != null) return false;
  return true;
}
