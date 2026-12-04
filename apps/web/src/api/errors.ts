import { z } from 'zod';
import { businessErrorText, listTime, REPORT_EXPORT_EXPIRED } from '@wms/contracts';
import { errorCopy, errorUi } from '../text';
import { accountError } from './account-error';
import { identityError } from './identity-error';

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
export function safeBusinessMessage(message: string, fallback: string): string {
  message = message.replace(/\bkg\b/g, errorUi.kilograms);
  // Never display exception text, embedded identifiers or a server stack.
  return message.length <= 240 && /^[\p{Script=Han}\d\s，。；：、！？（）《》【】“”‘’.,:+\-/%]+$/u.test(message)
    ? businessErrorText(message)
    : fallback;
}
export class ApiError extends Error {
  readonly time = listTime(new Date().toISOString());
  readonly fields: { path: (string | number)[]; message: string }[];
  /**
   * 服务端返回的中文说明原文（`message` 是经过统一映射的展示文本）。
   * 仅供按路由白名单的页面显示更具体的业务原因（如导入的文件级/逐行提示），
   * 显示前仍需经 `businessErrorText` 去掉内部技术词。
   */
  readonly serverMessage: string;
  constructor(
    message: string,
    public status: number,
    public traceId: string,
    public data?: unknown,
    public kind: ErrorKind = errorKind(status),
    public path = '',
  ) {
    const fallback = errorCopy[kind][0];
    const detail =
      kind === 'VALIDATION' ||
      (kind === 'CONFLICT' &&
        (/^库存(?:不足|包数或实重不足)/.test(message) ||
          (path === '/web/exports' && message === REPORT_EXPORT_EXPIRED)));
    const prerequisite =
      status === 409 && path === '/maintenance/restores' && message === errorUi.restoreTriggerPrerequisite;
    super(
      identityError(message, status, path, data) ??
        accountError(message, status, path) ??
        (prerequisite
          ? errorUi.restoreTriggerPrerequisite
          : detail
            ? safeBusinessMessage(message, fallback)
            : fallback),
    );
    this.name = 'ApiError';
    this.serverMessage = message;
    const parsed = fieldsSchema.safeParse(data);
    this.fields = (parsed.success ? (parsed.data.fields ?? []) : []).map((field) => ({
      path: field.path,
      message: safeBusinessMessage(field.message, errorUi.invalid),
    }));
  }
}
export function friendlyError(error: unknown): ApiError {
  if (error instanceof ApiError) return error;
  if (error instanceof z.ZodError)
    return new ApiError('', 422, '', {
      fields: error.issues.map((issue) => ({ path: issue.path, message: errorUi.invalid })),
    });
  if (error instanceof Error && safeBusinessMessage(error.message, '') !== '')
    return new ApiError(error.message, 422, '');
  return new ApiError('', 0, '', undefined, 'DATA_INVALID');
}
export const errorMessage = (error: unknown) => friendlyError(error).message;
export function diagnosticPath(path: string): string {
  return path
    .split('?')[0]!
    .split('/')
    .map((segment) => (/^[a-z][a-z-]*$/.test(segment) || !segment ? segment : ':record'))
    .join('/');
}
