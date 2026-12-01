import { ACCOUNT_TEXT, AUTH_TEXT } from '@wms/contracts';

// 账号管理（041）的错误文案由契约给出，且都是业务中文：账号重复 / 用户名规则 / 密码规则 /
// 不能停用自己 / 最后一个管理员 / 重复停用或启用 / 角色未变化 / 角色不足。
const messages = new Set<string>([
  ACCOUNT_TEXT.notFound,
  ACCOUNT_TEXT.exists,
  ACCOUNT_TEXT.usernameRule,
  ACCOUNT_TEXT.roleDenied,
  ACCOUNT_TEXT.selfDisable,
  ACCOUNT_TEXT.lastAdmin,
  ACCOUNT_TEXT.alreadyDisabled,
  ACCOUNT_TEXT.alreadyEnabled,
  ACCOUNT_TEXT.roleUnchanged,
  AUTH_TEXT.passwordRule,
  AUTH_TEXT.passwordTooLong,
]);

/**
 * `/accounts` 的失败文案直出：这些提示比 errorCopy 的通用兜底（如「保存冲突，请刷新后重试」）
 * 更能说明管理员该怎么做。其余路径保持原有兜底，避免把服务端细节带进页面。
 */
export function accountError(message: string, status: number, path: string): string | undefined {
  return path.startsWith('/accounts') && status >= 400 && messages.has(message) ? message : undefined;
}
