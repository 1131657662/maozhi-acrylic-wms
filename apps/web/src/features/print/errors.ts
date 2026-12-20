import { ApiError, safeBusinessMessage } from '../../api/errors';

/**
 * 打印相关错误只展示中文业务原因：服务端返回的说明先去掉内部技术词；
 * 没有可用说明时使用统一的中文兜底。不显示 Token、内网地址、SQL 或数据库信息。
 */
export function printErrorText(error: unknown): string {
  if (error instanceof ApiError) {
    const fallback = error.message || '操作未完成，请稍后重试';
    return (error.serverMessage && safeBusinessMessage(error.serverMessage, fallback)) || fallback;
  }
  if (error instanceof Error && error.message) return safeBusinessMessage(error.message, '操作未完成，请稍后重试');
  return '操作未完成，请稍后重试';
}

/** 502 PRINT_JOB_FAILED 等错误会带回已落库的任务编号，供失败后到打印记录重试。 */
export function errorJobId(error: unknown): string | null {
  if (!(error instanceof ApiError)) return null;
  const data = error.data;
  if (data && typeof data === 'object' && 'jobId' in data && typeof (data as { jobId?: unknown }).jobId === 'string')
    return (data as { jobId: string }).jobId;
  return null;
}
