import { ownerFilterCopy } from '@wms/contracts';
import { ApiError, friendlyError } from '../../api/errors';

/**
 * 后端 owner 作用域解析对未登记的货主筛选返回 422 `OWNER_NOT_FOUND`（原文为 ownerFilterCopy.unknown）。
 * 识别以该稳定业务码为主；消息比较只用于无业务码的旧错误对象兜底，不再作为唯一依据。
 */
export const UNKNOWN_OWNER_FILTER_CODE = 'OWNER_NOT_FOUND';

export function isUnknownOwnerError(error: unknown): boolean {
  if (error == null) return false;
  const info = friendlyError(error);
  // 新对象：ApiError 保留稳定业务码；即使展示文案以后调整（或服务端原文不同）也能识别。
  if (info.code === UNKNOWN_OWNER_FILTER_CODE) return true;
  // 已带其它业务码的错误不按文案猜（避免同句/包含关系的其他业务错误被误判）。
  if (error instanceof ApiError && error.code !== '') return false;
  // 旧对象兼容：旧构造器不保留 code 的 ApiError（serverMessage 为原文）或普通 Error（旧页面直接抛中文句）。
  const legacyMessage = error instanceof Error ? error.message : '';
  return [info.serverMessage, legacyMessage].some((text) => text.trim() === ownerFilterCopy.unknown);
}
