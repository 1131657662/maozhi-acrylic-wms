import { API_ERROR_CODES } from '@wms/contracts';
import { friendlyError, presentationFor } from '../../api/errors';

/**
 * R1/F25·F26：旧库尚未升级时，接口以稳定业务码 SCHEMA_NOT_MIGRATED 拒绝；
 * 页面只显示统一的业务中文说明（不显示迁移号/数据库设置名/原始路径），其他 409 走各自稳定码呈现。
 */
export function schemaNotMigratedMessage(error: unknown): string | undefined {
  if (error == null) return undefined;
  const info = friendlyError(error);
  if (info.code !== API_ERROR_CODES.SCHEMA_NOT_MIGRATED) return undefined;
  return presentationFor(info).message;
}
