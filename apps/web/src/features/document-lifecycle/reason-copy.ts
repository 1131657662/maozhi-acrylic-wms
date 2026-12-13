import type { LifecycleBlocker } from '@wms/contracts';

/**
 * P15-B：单据阻断原因与撤销/作废原因共用的中文映射。
 * 服务端原因里可能带仓库/货主/商品内部标识与流水号，界面只按原因代号显示业务中文，
 * 不出现库值、原始标识或 UUID。
 */
const blockedText: Record<string, string> = {
  ALREADY_POSTED: '本单已入账，只能申请撤销确认，不能直接作废。',
  SCAN_DEPENDENCY: '本单已有扫码记录，不能作废。',
  HANDOFF_DEPENDENCY: '本单已有设备交接记录，不能作废。',
  PDA_EXPOSURE: '本单已下发 PDA 或下发状态不明，不能作废。',
  // P15-RV-02：批量撤销预览会把「未入账（只能作废）」记为 INVALID_TRANSITION，
  // 单号不存在/改由应用错误码回传时也可能带 NOT_FOUND；一并给业务中文，未知 code 走兜底。
  INVALID_TRANSITION: '本单尚未入账，只能作废，不能撤销确认。',
  NOT_FOUND: '单据不存在或已删除，不能撤销。',
  LEGACY_READ_ONLY: '历史单据只读，不能撤销或作废。',
  DOCUMENT_CLOSED: '本单已终结，不能重复处理。',
  ORIGINAL_EVIDENCE_MISSING: '原确认记录或逐项流水不完整，暂不能自动撤销。',
  CORRECTED_REVERSAL_BLOCKED: '更正流水不完整、不连续或夹有其他库存动作，禁止自动撤销；原单及更正证据保留。',
  DOWNSTREAM_DEPENDENCY: '本单之后已有后续库存动作，禁止自动撤销；请先核对库存记录。',
  STOCK_EVIDENCE_MISMATCH: '当前库存与原确认结果不一致，请先核对库存记录。',
  INSUFFICIENT_STOCK: '反向补偿会使库存包数或重量为负，操作未执行。',
  INTERNAL_ERROR: '系统暂时无法完成核对，请稍后重试。',
};

export const reasonCopy = {
  blockedTitle: '本单暂不能撤销或作废',
  blockedInline: '本单暂不能撤销或作废：',
  emptyReason: '原因未记录',
  unknownBlocked: '当前状态不满足撤销或作废条件，请核对原单与库存记录。',
  reverse: '撤销误确认',
  void: '作废未入账单据',
} as const;

export function blockerText(blocker: Pick<LifecycleBlocker, 'code'>): string {
  return blockedText[blocker.code] ?? reasonCopy.unknownBlocked;
}

export function blockerTexts(blockers: Pick<LifecycleBlocker, 'code'>[]): string[] {
  return blockers.map((blocker) => blockerText(blocker));
}

export function blockerSummary(blockers: Pick<LifecycleBlocker, 'code'>[]): string {
  return blockerTexts(blockers).join('；');
}

/** 撤销/作废/更正原因：空值统一显示“原因未记录”，不把库值或原始标识带到界面。 */
export function reasonText(reason: string | null | undefined, fallback: string = reasonCopy.emptyReason): string {
  const text = reason?.trim();
  return text ? text : fallback;
}
