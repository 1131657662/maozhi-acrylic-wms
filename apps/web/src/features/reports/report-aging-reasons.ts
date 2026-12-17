import type { ReportAgingChart } from '@wms/contracts';

export interface AgingReasonSummary {
  hasReasons: boolean;
  /** 首屏一行可见的关键原因。 */
  keyReason: string;
  /** 完整原因列表（去重、去空）。 */
  reasons: string[];
}

/** R09（P20）：库龄原因首屏一行 + 完整列表，不依赖 Tooltip/隐藏列。 */
export function agingReasonSummary(
  chart: Pick<ReportAgingChart, 'reasons' | 'closingGrams' | 'unagedGrams'> | undefined,
): AgingReasonSummary {
  const reasons = [...new Set((chart?.reasons ?? []).filter(Boolean))];
  return {
    hasReasons: reasons.length > 0,
    keyReason: reasons[0] ?? '',
    reasons,
  };
}

/** compact 态说明：具体原因必须可见，不只显示笼统「不可验证」。 */
export function agingCompactDescription(
  base: string,
  summary: AgingReasonSummary,
): string {
  return summary.keyReason ? `${base}；${summary.keyReason}` : base;
}
