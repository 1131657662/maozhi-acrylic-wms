import { ApiError, friendlyError, presentationFor, type ErrorPresentation } from '../../api/errors';
import { printCopy } from './copy';

/**
 * 打印相关错误的统一呈现（与全站同一来源）：
 * - 5xx 写操作/超时/断网不再说“未保存”；PRINT_JOB_FAILED 是已记录失败，给出“查看打印记录”；
 * - 不展示原始后台异常文本、路径、追踪号或内部编号。
 */
export function printErrorPresentation(error: unknown): ErrorPresentation {
  return presentationFor(friendlyError(error));
}

export function printErrorText(error: unknown): string {
  return printErrorPresentation(error).message;
}

export type PrintSubmitKind = 'print' | 'reportExport';

/**
 * 打印/导出模板提交失败的统一反馈：只读取既有呈现的 outcome，不改分类/状态码。
 * - 明确未提交（rejected）：显示“未提交打印/导出模板：原因”；
 * - 结果未知（unknown）：引导先查看打印记录，不承诺未提交或不会重复；
 * - 已记录任务但文件生成失败（PRINT_JOB_FAILED）沿用“打印文件未生成”既有呈现，不误称未提交。
 */
export function printSubmitErrorText(error: unknown, kind: PrintSubmitKind = 'print'): string {
  const friendly = friendlyError(error);
  const presentation = presentationFor(friendly);
  const copy = kind === 'reportExport' ? printCopy.reportExport.submitFailed : printCopy.panel.submitFailed;
  if (presentation.outcome === 'rejected') {
    if (friendly.code === 'PRINT_JOB_FAILED') return presentation.message;
    const reason = presentation.reason || presentation.title || presentation.message;
    return copy.rejected(reason);
  }
  if (presentation.outcome === 'unknown') return copy.unknown;
  return presentation.message;
}

/** 502 PRINT_JOB_FAILED 等错误会带回已落库的任务编号，供失败后到打印记录核对。 */
export function errorJobId(error: unknown): string | null {
  if (!(error instanceof ApiError)) return null;
  const data = error.data;
  if (data && typeof data === 'object' && 'jobId' in data && typeof (data as { jobId?: unknown }).jobId === 'string')
    return (data as { jobId: string }).jobId;
  return null;
}
