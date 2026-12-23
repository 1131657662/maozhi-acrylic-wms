import { z } from 'zod';

export const AUTH_POLICY = {
  passwordMinBytes: 12,
  passwordMaxBytes: 72,
  legacyPasswordMaxLength: 128,
  displayNameMaxLength: 80,
  failureLimit: 5,
  lockMs: 15 * 60_000,
  httpWindowMs: 15 * 60_000,
  httpLimit: 20,
  tokenBytes: 32,
  bcryptRounds: 12,
  sessionPageSize: 10,
} as const;

// P12-1：渠道会话 TTL 集中定义。PDA 30 天只是服务端上限预留，端侧持久化归 P12-5。
export const SESSION_TTL_MS = {
  web: 8 * 3_600_000,
  miniapp: 8 * 3_600_000,
  pda: 30 * 24 * 3_600_000,
} as const;
export type SessionChannel = keyof typeof SESSION_TTL_MS;

export const AUTH_TEXT = {
  invalidCredentials: '用户名或密码错误',
  unauthorized: '登录已过期，请重新登录；本机扫码记录会保留',
  locked: '账号暂时锁定，请稍后重试',
  oldPassword: '原密码不正确，请重新输入',
  passwordRule: '新密码需为 12–72 字节，并包含英文字母和数字',
  passwordTooLong: '新密码不能超过 72 字节，中文等字符会占用多个字节',
  legacyPassword: '当前密码超过安全长度，请到网页个人中心修改密码',
  missingSession: '该登录会话不存在或已撤销',
  rateLimited: '登录尝试过多，请稍后重试',
  disabled: '该账号已停用，请联系管理员',
} as const;

// P12-1：小程序 OpenID 绑定文案；不向前端暴露 OpenID、hash 或 appid。
export const MINIAPP_TEXT = {
  bindRequired: '该微信尚未绑定账号，请先输入用户名和密码完成绑定',
  wechatAlreadyBound: '该微信已绑定其他账号，请先在原账号解绑或联系管理员',
  accountAlreadyBound: '该账号已绑定其他微信，请先解绑',
  codeInvalid: '微信登录凭证无效或已过期，请重新打开小程序',
  notConfigured: '微信登录尚未配置，请联系管理员',
  unavailable: '微信服务暂时不可用，请稍后重试',
} as const;

// 基础多用户（041）：只有管理员与仓管员两种角色，不存在自定义角色或权限点。
export const accountRoleSchema = z.enum(['admin', 'operator']);
export type AccountRole = z.infer<typeof accountRoleSchema>;
export const accountRoleLabels: Record<AccountRole, string> = { admin: '管理员', operator: '仓管员' };
export const ACCOUNT_POLICY = {
  usernameMinLength: 2,
  usernameMaxLength: 32,
  usernamePattern: /^[A-Za-z0-9][A-Za-z0-9_.-]*$/,
} as const;
export const ACCOUNT_TEXT = {
  notFound: '该账号不存在',
  exists: '用户名已被使用，请换一个',
  usernameRule: '用户名为 2–32 位，以字母或数字开头，可含字母、数字、下划线、点或短横线',
  roleDenied: '该账号没有此操作权限，请联系管理员',
  selfDisable: '不能停用当前登录账号',
  lastAdmin: '系统至少保留一个启用的管理员，不能停用或降级最后一个管理员',
  alreadyDisabled: '该账号已停用，无需重复停用',
  alreadyEnabled: '该账号已启用，无需重复启用',
  roleUnchanged: '角色未变化，无需保存',
  schemaNotMigrated: '当前系统还未完成账号升级，请联系管理员处理后再试',
} as const;

export function passwordRuleError(password: string): string | null {
  const bytes = new TextEncoder().encode(password).length;
  if (bytes > AUTH_POLICY.passwordMaxBytes) return AUTH_TEXT.passwordTooLong;
  return bytes < AUTH_POLICY.passwordMinBytes || !/[a-zA-Z]/.test(password) || !/[0-9]/.test(password)
    ? AUTH_TEXT.passwordRule
    : null;
}

export const profileInputSchema = z.strictObject({
  displayName: z.string().trim().max(AUTH_POLICY.displayNameMaxLength),
});
// Business password rules are validated by the service, with explicit safe messages.
export const passwordInputSchema = z.strictObject({
  oldPassword: z.string().min(1).max(AUTH_POLICY.legacyPasswordMaxLength),
  newPassword: z.string(),
});
export const profileSchema = z.object({
  username: z.string(),
  displayName: z.string().nullable(),
  channel: z.enum(['web', 'pda', 'miniapp']),
  lastLoginAt: z.iso.datetime().nullable(),
  expiresAt: z.iso.datetime(),
  passwordChangedAt: z.iso.datetime().nullable(),
});
export const accountSessionSchema = z.object({
  id: z.uuid(),
  channel: z.enum(['web', 'pda', 'miniapp']),
  createdAt: z.iso.datetime(),
  expiresAt: z.iso.datetime(),
  isCurrent: z.boolean(),
});
export const accountSessionsSchema = z.array(accountSessionSchema);
export const revokeSessionResultSchema = z.object({ current: z.boolean() });
// 管理员账号管理（041）：列表不返回密码、哈希或令牌。
export const managedAccountSchema = z.object({
  username: z.string(),
  displayName: z.string().nullable(),
  role: accountRoleSchema,
  disabledAt: z.iso.datetime().nullable(),
  lastLoginAt: z.iso.datetime().nullable(),
  miniappAvailable: z.boolean(),
  miniappBound: z.boolean(),
  miniappLastLoginAt: z.iso.datetime().nullable(),
});
export const managedAccountListSchema = z.array(managedAccountSchema);
export const accountCreateSchema = z.strictObject({
  username: z.string().trim().min(1).max(ACCOUNT_POLICY.usernameMaxLength * 2),
  displayName: z.string().trim().max(AUTH_POLICY.displayNameMaxLength).optional(),
  password: z.string().min(1).max(AUTH_POLICY.legacyPasswordMaxLength),
  role: accountRoleSchema.default('operator'),
});
export const accountRoleInputSchema = z.strictObject({ role: accountRoleSchema });
export const accountPasswordResetSchema = z.strictObject({
  password: z.string().min(1).max(AUTH_POLICY.legacyPasswordMaxLength),
});
export const miniappLoginSchema = z.strictObject({
  code: z.string().trim().min(1).max(512),
});
export const miniappBindSchema = z.strictObject({
  code: z.string().trim().min(1).max(512),
  username: z.string().trim().min(1).max(80),
  password: z.string().min(1).max(AUTH_POLICY.legacyPasswordMaxLength),
});
export type Profile = z.infer<typeof profileSchema>;
export type AccountSession = z.infer<typeof accountSessionSchema>;
export type PasswordInput = z.infer<typeof passwordInputSchema>;
export type ManagedAccount = z.infer<typeof managedAccountSchema>;
export type AccountCreateInput = z.infer<typeof accountCreateSchema>;
export type AccountRoleInput = z.infer<typeof accountRoleInputSchema>;
export type AccountPasswordResetInput = z.infer<typeof accountPasswordResetSchema>;
export type MiniappLoginInput = z.infer<typeof miniappLoginSchema>;
export type MiniappBindInput = z.infer<typeof miniappBindSchema>;
