import { API_ERROR_CODES } from '@wms/contracts';
import { friendlyError, presentationFor } from '../../api/errors';
import { statementCopy as t } from './copy';

/**
 * R1/F25·F26 月单错误统一来源：标题/原因/动作来自稳定业务码呈现；
 * 不再直出服务端原文，也不再按 HTTP 409 泛化为“月单版本已变化”。
 */
export function statementErrorMessage(error: unknown): string {
  return presentationFor(friendlyError(error)).message;
}

/** 仅当稳定业务码为月单版本冲突时提示版本已变化；关账/盘点暂停等其他 409 走各自真实原因。 */
export function statementVersionConflictHint(error: unknown): string | undefined {
  return friendlyError(error).code === API_ERROR_CODES.STATEMENT_VERSION_CONFLICT
    ? t.errors.versionConflictHint
    : undefined;
}
