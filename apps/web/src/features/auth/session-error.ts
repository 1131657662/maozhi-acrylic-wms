import { ApiError, presentationFor } from '../../api/errors';

/** 稳定业务码中表示“当前没有可用登录会话”的集合。 */
const SESSION_MISSING_CODES: readonly string[] = ['UNAUTHORIZED', 'SESSION_NOT_FOUND', 'ACCOUNT_DISABLED'];

/**
 * R1/F25·F26：会话缺失/失效按稳定业务码识别（UNAUTHORIZED / ACCOUNT_DISABLED 等），
 * 不再把任何 401/403 响应当作“未登录”。仅兼容确实没有业务码的信封外 401。
 */
export function isSessionMissingError(error: unknown): boolean {
  if (!(error instanceof ApiError)) return false;
  if (SESSION_MISSING_CODES.includes(error.code)) return true;
  return error.code === '' && error.status === 401;
}

/** 登录失败提示来自全站统一呈现；非业务错误不直出底层异常原文。 */
export function loginFailureMessage(cause: unknown, fallback: string): string {
  if (!(cause instanceof ApiError)) return fallback;
  return presentationFor(cause).message || fallback;
}
