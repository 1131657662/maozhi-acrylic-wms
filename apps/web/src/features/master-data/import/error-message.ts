import { businessErrorText } from '@wms/contracts';
import { ApiError, friendlyError } from '../../../api/errors';

/** 导入端点路径前缀：只有这些请求把服务端中文原因直出给用户（文件级/逐行提示更具体）。 */
const IMPORT_ROUTE = '/master/import';
const MESSAGE_MAX = 240;

/**
 * 导入相关失败的中文说明：服务端原因包含行号、可用列、文件格式等具体信息，
 * 统一错误映射会退化成通用提示，所以这里按路由白名单取原文，并经 `businessErrorText` 清洗。
 */
export function importErrorMessage(error: unknown): string {
  if (isImportError(error)) {
    const text = businessErrorText(error.serverMessage).trim();
    if (text && text.length <= MESSAGE_MAX) return text;
  }
  return friendlyError(error).message;
}

/** 预览任务被清理（404）或预览过期/确认冲突（409）时，页面提示重新上传并预览。 */
export function importNeedsRestart(error: unknown): boolean {
  return isImportError(error) && (error.status === 404 || error.status === 409);
}

function isImportError(error: unknown): error is ApiError {
  return error instanceof ApiError && error.path.startsWith(IMPORT_ROUTE);
}
