import type { AccountRole } from '@wms/contracts';

export interface CreateAccountFormValues {
  username?: string;
  displayName?: string;
  password?: string;
  confirmPassword?: string;
}

export interface ResetPasswordFormValues {
  password?: string;
  confirmPassword?: string;
}

/**
 * 新建账号关闭脏检查：任一字段有内容或角色已偏离默认值即提示。
 * 仅用于关闭确认，不把密码等输入写入草稿/本地存储。
 */
export function createAccountFormDirty(
  values: CreateAccountFormValues,
  role: AccountRole,
  initialRole: AccountRole = 'operator',
): boolean {
  return Boolean(
    values.username?.trim() ||
      values.displayName?.trim() ||
      values.password ||
      values.confirmPassword ||
      role !== initialRole,
  );
}

/** 重置密码关闭脏检查：只检查内存中的表单值；密码永不落盘。 */
export function resetPasswordFormDirty(values: ResetPasswordFormValues): boolean {
  return Boolean(values.password || values.confirmPassword);
}
