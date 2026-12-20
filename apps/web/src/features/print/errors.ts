import { ApiError, friendlyError, presentationFor, type ErrorPresentation } from '../../api/errors';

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

/** 502 PRINT_JOB_FAILED 等错误会带回已落库的任务编号，供失败后到打印记录核对。 */
export function errorJobId(error: unknown): string | null {
  if (!(error instanceof ApiError)) return null;
  const data = error.data;
  if (data && typeof data === 'object' && 'jobId' in data && typeof (data as { jobId?: unknown }).jobId === 'string')
    return (data as { jobId: string }).jobId;
  return null;
}
