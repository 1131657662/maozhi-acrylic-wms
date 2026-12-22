import { z } from 'zod';
import {
  API_ERROR_CODES,
  errorSpecFor,
  listTime,
  type ErrorCategory,
  type ErrorOutcome,
  type ErrorSeverity,
} from '@wms/contracts';
import { errorCopy, errorUi } from '../text';
import { accountError } from './account-error';
import { describeApiError, safeBusinessReason, type ApiErrorFacts, type ErrorContext, type ErrorPresentation } from './error-presentation';
import { identityError } from './identity-error';

export type { ErrorAction, ErrorContext, ErrorPresentation } from './error-presentation';
export { describeApiError, safeBusinessReason } from './error-presentation';

export type ErrorKind = keyof typeof errorCopy;
const fieldsSchema = z.object({
  fields: z.array(z.object({ path: z.array(z.union([z.string(), z.number()])), message: z.string() })).optional(),
});
export function errorKind(status: number): ErrorKind {
  if (status === 401) return 'UNAUTHORIZED';
  if (status === 403) return 'FORBIDDEN';
  if (status === 404) return 'NOT_FOUND';
  if (status === 409) return 'CONFLICT';
  if (status === 408 || status === 504) return 'TIMEOUT';
  if ([502, 503].includes(status)) return 'UNAVAILABLE';
  if (status >= 500) return 'SERVER';
  return 'VALIDATION';
}
/** 严格安全筛选后的业务中文原因（kg→千克；拒绝路径/内部编码/技术词）。 */
export function safeBusinessMessage(message: string, fallback: string): string {
  return safeBusinessReason(message, fallback);
}

export interface ApiErrorOptions {
  /** 服务端稳定业务码（错误信封顶层 code）；无信封/客户端错误时使用 CLIENT_* 合成码或空串。 */
  code?: string;
  /** 真实请求路径（仅用于生成查看记录入口，不展示、不进入 message）。 */
  requestPath?: string;
  /** 是否写请求（非 GET/HEAD）。 */
  isWrite?: boolean;
}

export class ApiError extends Error {
  readonly time = listTime(new Date().toISOString());
  readonly fields: { path: (string | number)[]; message: string }[];
  /**
   * 服务端返回的中文说明原文（`message` 是统一的业务展示文本）。
   * 只在严格安全筛选通过后用于未登记 4xx 的原因补充与校验明细，不透传原始异常。
   */
  readonly serverMessage: string;
  /** 稳定业务码（可能为空串：旧式直接构造/无信封响应）。 */
  readonly code: string;
  /** 分类以稳定业务码为准；无码时按结果类别兜底。 */
  readonly category: ErrorCategory;
  /** 写请求的结果三分（rejected/unknown）；读请求为 undefined。 */
  readonly outcome?: ErrorOutcome;
  readonly severity: ErrorSeverity;
  /** 是否写请求。 */
  readonly isWrite: boolean;
  /** 原始请求路径（内部生成入口用，不展示）。 */
  readonly requestPath: string;
  /** 默认上下文下的呈现；页面/通知可用 presentationFor 注入管理员等上下文。 */
  readonly presentation: ErrorPresentation;
  /** 是否为认证/账号接口的无码兼容直出（旧式直接构造）。 */
  readonly legacyExact: boolean;

  constructor(
    message: string,
    public status: number,
    public traceId: string,
    public data?: unknown,
    public kind: ErrorKind = errorKind(status),
    public path = '',
    options: ApiErrorOptions = {},
  ) {
    const isWrite = options.isWrite ?? false;
    const requestPath = options.requestPath ?? path;
    const code = options.code ?? '';
    const parsedFields = fieldsSchema.safeParse(data);
    const fields = (parsedFields.success ? (parsedFields.data.fields ?? []) : []).map((field) => ({
      path: field.path,
      message: safeBusinessReason(field.message, errorUi.invalid),
    }));
    const legacyExactValue = code ? undefined : (identityError(message, status, path, data) ?? accountError(message, status, path));
    const facts: ApiErrorFacts = {
      code,
      status,
      kind,
      data,
      requestPath,
      isWrite,
      serverMessage: message,
      fields,
    };
    const presentation: ErrorPresentation = legacyExactValue
      ? {
          title: legacyExactValue,
          reason: '',
          message: legacyExactValue,
          severity: 'error',
          category: status === 401 ? 'auth' : errorSpecFor(code)?.category ?? fallbackCategory(status),
          ...(isWrite ? { outcome: 'rejected' as ErrorOutcome } : {}),
          actions: status === 401 ? [{ label: '去登录', kind: 'login' }] : [],
        }
      : describeApiError(facts);
    super(presentation.message);
    this.name = 'ApiError';
    this.serverMessage = message;
    this.code = code;
    this.isWrite = isWrite;
    this.requestPath = requestPath;
    this.presentation = presentation;
    this.category = presentation.category;
    this.outcome = presentation.outcome;
    this.severity = presentation.severity;
    this.legacyExact = Boolean(legacyExactValue);
    this.fields = fields;
  }
}

function fallbackCategory(status: number): ErrorCategory {
  if (status === 401) return 'auth';
  if (status === 403) return 'permission';
  if (status === 404) return 'not_found';
  if (status === 409) return 'other';
  if (status === 413) return 'payload';
  if (status === 429) return 'rate_limit';
  if (status >= 500) return 'server';
  return 'validation';
}

/** 按当前 UI 上下文（管理员/普通用户）取统一呈现；动作链接会按上下文生成。 */
export function presentationFor(error: ApiError, ctx: ErrorContext = {}): ErrorPresentation {
  if (error.legacyExact) return error.presentation;
  return describeApiError(
    {
      code: error.code,
      status: error.status,
      kind: error.kind,
      data: error.data,
      requestPath: error.requestPath,
      isWrite: error.isWrite,
      serverMessage: error.serverMessage,
      fields: error.fields,
    },
    ctx,
  );
}

export function friendlyError(error: unknown): ApiError {
  if (error instanceof ApiError) return error;
  if (error instanceof z.ZodError)
    return new ApiError(
      '',
      422,
      '',
      { fields: error.issues.map((issue) => ({ path: issue.path, message: errorUi.invalid })) },
      'VALIDATION',
      '',
      { code: API_ERROR_CODES.VALIDATION_ERROR },
    );
  if (error instanceof Error && safeBusinessReason(error.message, '') !== '')
    return new ApiError(error.message, 422, '', undefined, 'VALIDATION', '', { code: API_ERROR_CODES.VALIDATION_ERROR });
  return new ApiError('', 0, '', undefined, 'DATA_INVALID', '', {
    code: API_ERROR_CODES.CLIENT_RESPONSE_INVALID,
    isWrite: false,
  });
}
export const errorMessage = (error: unknown) => friendlyError(error).message;
export function diagnosticPath(path: string): string {
  return path
    .split('?')[0]!
    .split('/')
    .map((segment) => (/^[a-z][a-z-]*$/.test(segment) || !segment ? segment : ':record'))
    .join('/');
}
