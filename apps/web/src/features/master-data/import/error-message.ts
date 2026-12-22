import { friendlyError, presentationFor } from '../../../api/errors';

/** 需要重新上传并预览的业务码（稳定业务码判定，不再看 HTTP 404/409）。 */
const RESTART_CODES = new Set([
  'MASTER_IMPORT_JOB_NOT_FOUND',
  'MASTER_IMPORT_PREVIEW_EXPIRED',
  'MASTER_IMPORT_JOB_INVALID',
  'MASTER_IMPORT_CONFLICT',
  'MASTER_IMPORT_KIND_MISMATCH',
  'CATALOG_TEMPLATE_STALE',
]);

/**
 * R1/F25·F26 导入失败说明：按稳定业务码呈现（统一标题/原因/动作）；
 * 文件级/逐行中文原因只在通过严格安全筛选时作为原因补充，不透传原始异常/路径/编码。
 */
export function importErrorMessage(error: unknown): string {
  return presentationFor(friendlyError(error)).message;
}

/** 预览任务被清理、预览过期或确认冲突时，页面提示重新上传并预览。 */
export function importNeedsRestart(error: unknown): boolean {
  return RESTART_CODES.has(friendlyError(error).code);
}
