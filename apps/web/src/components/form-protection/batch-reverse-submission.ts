/**
 * F22：批量撤销提交前的原因校验与失败三分处置。
 * 明确拒绝（rejected）没有执行，可释放原请求身份并允许修改原因/日期后重新提交；
 * 结果未知（unknown）必须保留原请求键与正文，继续沿用原键核对或重试。
 */
export type BatchReverseFailureDisposition = 'released' | 'preserved';

export function isValidBatchReverseReason(value: string): boolean {
  return value.trim().length > 0;
}

export function batchReverseFailureDisposition(error: unknown): BatchReverseFailureDisposition {
  if (typeof error === 'object' && error !== null && 'outcome' in error) {
    const outcome = (error as { outcome?: unknown }).outcome;
    if (outcome === 'rejected') return 'released';
    if (outcome === 'unknown') return 'preserved';
  }
  // 没有明确三分依据的异常不能当作“未执行”而更换幂等键。
  return 'preserved';
}
