/**
 * R04：模板校验结果的客户端绑定（纯函数，可单测）。
 * 每次文件选择/移除、模板上下文变化、重新校验都会推进请求序号（epoch.seq）；
 * 校验响应只有与“最新序号 + 当前文件对象 + 当前上下文”完全一致时才允许写入页面/下载/应用。
 * 注意：File 按对象引用比较（同一文件重新选择也会得到新的 File 对象）。
 */
export interface ValidationEpoch {
  seq: number;
  file: File | null;
  contextKey: string;
}

export interface ValidationTicket {
  seq: number;
  file: File;
  contextKey: string;
}

export interface TemplateContextInput {
  versionId: number | null;
  ownerCode: string;
  templateId?: string | null;
  templateVersion?: string | number | null;
  sourceSnapshotSha256?: string | null;
  sourceKeyDefSha256?: string | null;
}

/** 模板硬上下文键：候选版本、货主、模板 id/版本、来源快照摘要、来源键定义摘要。 */
export function templateContextKey(input: TemplateContextInput): string {
  return JSON.stringify([
    input.versionId ?? null,
    input.ownerCode,
    input.templateId ?? null,
    input.templateVersion ?? null,
    input.sourceSnapshotSha256 ?? null,
    input.sourceKeyDefSha256 ?? null,
  ]);
}

export function createValidationEpoch(contextKey = ''): ValidationEpoch {
  return { seq: 0, file: null, contextKey };
}

/** 选择或移除文件：旧序号立即作废，后续旧响应不能再生效。 */
export function selectValidationFile(epoch: ValidationEpoch, file: File | null): ValidationEpoch {
  return { seq: epoch.seq + 1, file, contextKey: epoch.contextKey };
}

/** 模板/版本/货主上下文变化：旧序号立即作废；已选文件保留但必须对新上下文重新校验。 */
export function invalidateValidationContext(epoch: ValidationEpoch, contextKey: string): ValidationEpoch {
  return { seq: epoch.seq + 1, file: epoch.file, contextKey };
}

/** 发起一次校验：取得本次请求的票（序号 + 当前文件 + 当前上下文）；无文件时不发起。 */
export function startValidationTicket(epoch: ValidationEpoch): { epoch: ValidationEpoch; ticket: ValidationTicket | null } {
  const file = epoch.file;
  if (!file) return { epoch, ticket: null };
  const next: ValidationEpoch = { seq: epoch.seq + 1, file, contextKey: epoch.contextKey };
  return { epoch: next, ticket: { seq: next.seq, file, contextKey: next.contextKey } };
}

/** 响应/结果是否仍属于当前最新状态（迟到响应、换/删文件、乱序、上下文变化均返回 false）。 */
export function isValidationTicketCurrent(epoch: ValidationEpoch, ticket: ValidationTicket | null | undefined): ticket is ValidationTicket {
  return Boolean(
    ticket && ticket.seq === epoch.seq && ticket.contextKey === epoch.contextKey && ticket.file === epoch.file,
  );
}

/** 应用/下载前复检：弹窗打开后若换/删文件、换模板或重新校验，捕获的票不再有效，必须拒绝。 */
export function canCommitValidation(epoch: ValidationEpoch, captured: ValidationTicket | null | undefined): captured is ValidationTicket {
  return isValidationTicketCurrent(epoch, captured);
}
