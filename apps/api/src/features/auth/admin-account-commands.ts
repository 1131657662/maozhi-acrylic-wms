import bcrypt from 'bcryptjs';
import {
  ACCOUNT_POLICY,
  ACCOUNT_TEXT,
  AUTH_POLICY,
  passwordRuleError,
  type AccountCreateInput,
  type AccountPasswordResetInput,
  type AccountRole,
  type ManagedAccount,
} from '@wms/contracts';
import type { Database, Row } from '../../db/mysql.ts';
import { wechatBindingReady } from '../../db/schema-support.ts';
import { audit, type Actor } from '../../shared/audit.ts';
import { AppError } from '../../shared/errors.ts';
import { readAccount } from './admin-accounts.ts';
import { revokeActiveBindings } from './wechat-bindings.ts';

interface AccountCommand {
  username: string;
  actor: Actor;
}

export function usernameRuleError(username: string): string | null {
  return username.length < ACCOUNT_POLICY.usernameMinLength ||
    username.length > ACCOUNT_POLICY.usernameMaxLength ||
    !ACCOUNT_POLICY.usernamePattern.test(username)
    ? ACCOUNT_TEXT.usernameRule
    : null;
}

function duplicate(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === 'ER_DUP_ENTRY';
}

function checkedUsername(value: unknown): string {
  const username = typeof value === 'string' ? value.trim() : '';
  const rule = usernameRuleError(username);
  if (rule) throw new AppError('USERNAME_RULE', rule, 422);
  return username;
}

/**
 * 全部账号写命令都先按用户名升序锁住 owner 全表，再计算「剩余启用管理员」：
 * - 两个管理员并发停用/降级时串行执行，最后一个 admin 不会被同时停掉；
 * - 全部命令共用同一把锁顺序，避免互相死锁。
 * owner 表只有少数账号，锁全表与只锁目标行的代价差异可以忽略。
 */
async function lockAccounts(db: Database): Promise<Row[]> {
  return db.all('SELECT username,role,disabled_at FROM owner ORDER BY username FOR UPDATE');
}

function activeAdmins(rows: readonly Row[]): number {
  return rows.filter((row) => row.role === 'admin' && row.disabled_at == null).length;
}

function target(rows: readonly Row[], username: string): Row {
  const row = rows.find((item) => item.username === username);
  if (!row) throw new AppError('ACCOUNT_NOT_FOUND', ACCOUNT_TEXT.notFound, 404);
  return row;
}

function roleOf(row: Row): AccountRole {
  return row.role === 'operator' ? 'operator' : 'admin';
}

export async function createAccount(
  db: Database,
  command: { input: AccountCreateInput; actor: Actor },
): Promise<ManagedAccount> {
  const username = checkedUsername(command.input.username);
  const rule = passwordRuleError(command.input.password);
  if (rule) throw new AppError('PASSWORD_RULE', rule, 422);
  const displayName = command.input.displayName?.trim() || null;
  const passwordHash = await bcrypt.hash(command.input.password, AUTH_POLICY.bcryptRounds);
  return db.transaction(async (tx) => {
    if ((await lockAccounts(tx)).some((row) => row.username === username))
      throw new AppError('ACCOUNT_EXISTS', ACCOUNT_TEXT.exists, 409);
    try {
      await tx.run('INSERT INTO owner(username,password_hash,display_name,role) VALUES(?,?,?,?)', [
        username,
        passwordHash,
        displayName,
        command.input.role,
      ]);
    } catch (error) {
      // 并发创建同名账号由主键兜底，仍按明确的「用户名已被使用」返回。
      if (duplicate(error)) throw new AppError('ACCOUNT_EXISTS', ACCOUNT_TEXT.exists, 409);
      throw error;
    }
    await audit(tx, command.actor, {
      action: 'account.create',
      targetId: username,
      before: null,
      after: { username, role: command.input.role, disabled: false },
    });
    return readAccount(tx, username);
  });
}

export async function disableAccount(db: Database, command: AccountCommand): Promise<ManagedAccount> {
  return db.transaction(async (tx) => {
    const rows = await lockAccounts(tx);
    const row = target(rows, command.username);
    if (row.username === command.actor.username)
      throw new AppError('ACCOUNT_SELF_DISABLE', ACCOUNT_TEXT.selfDisable, 409);
    if (row.disabled_at != null) throw new AppError('ACCOUNT_ALREADY_DISABLED', ACCOUNT_TEXT.alreadyDisabled, 409);
    if (roleOf(row) === 'admin' && activeAdmins(rows) <= 1)
      throw new AppError('ACCOUNT_LAST_ADMIN', ACCOUNT_TEXT.lastAdmin, 409);
    await tx.run('UPDATE owner SET disabled_at=UTC_TIMESTAMP(3) WHERE username=?', [command.username]);
    await tx.run('DELETE FROM sessions WHERE username=?', [command.username]);
    await audit(tx, command.actor, {
      action: 'account.disable',
      targetId: command.username,
      before: { username: command.username, role: roleOf(row), disabled: false },
      after: {
        username: command.username,
        role: roleOf(row),
        disabled: true,
        sessionsRevoked: true,
        wechatBindingRevoked: false,
      },
    });
    return readAccount(tx, command.username);
  });
}

export async function enableAccount(db: Database, command: AccountCommand): Promise<ManagedAccount> {
  return db.transaction(async (tx) => {
    const rows = await lockAccounts(tx);
    const row = target(rows, command.username);
    if (row.disabled_at == null) throw new AppError('ACCOUNT_ALREADY_ENABLED', ACCOUNT_TEXT.alreadyEnabled, 409);
    await tx.run('UPDATE owner SET disabled_at=NULL WHERE username=?', [command.username]);
    await audit(tx, command.actor, {
      action: 'account.enable',
      targetId: command.username,
      before: { username: command.username, role: roleOf(row), disabled: true },
      after: { username: command.username, role: roleOf(row), disabled: false },
    });
    return readAccount(tx, command.username);
  });
}

export async function resetAccountPassword(
  db: Database,
  command: AccountCommand & { input: AccountPasswordResetInput },
): Promise<ManagedAccount> {
  // 059 未应用时不能假装解绑成功；重置是「改密 + 撤销全部会话 + 解绑小程序」的完整动作。
  if (!(await wechatBindingReady(db)))
    throw new AppError('SCHEMA_NOT_MIGRATED', ACCOUNT_TEXT.schemaNotMigrated, 409);
  const rule = passwordRuleError(command.input.password);
  if (rule) throw new AppError('PASSWORD_RULE', rule, 422);
  const passwordHash = await bcrypt.hash(command.input.password, AUTH_POLICY.bcryptRounds);
  return db.transaction(async (tx) => {
    target(await lockAccounts(tx), command.username);
    // 改密 + 递增 auth_epoch + 删除全部会话：该账号在 Web/PDA/小程序的旧令牌立即失效，须重新登录。
    await tx.run(
      `UPDATE owner SET password_hash=?,password_changed_at=UTC_TIMESTAMP(3),auth_epoch=auth_epoch+1
      WHERE username=?`,
      [passwordHash, command.username],
    );
    await tx.run('DELETE FROM sessions WHERE username=?', [command.username]);
    const bindingRevoked = await revokeActiveBindings(tx, command.username);
    await audit(tx, command.actor, {
      action: 'account.password-reset',
      targetId: command.username,
      before: null,
      after: {
        username: command.username,
        sessionsRevoked: true,
        wechatBindingRevoked: bindingRevoked > 0,
      },
    });
    return readAccount(tx, command.username);
  });
}

/** 管理员解绑小程序：只撤销绑定与 miniapp 会话，Web/PDA 会话保留。 */
export async function unbindAccountWechat(db: Database, command: AccountCommand): Promise<ManagedAccount> {
  if (!(await wechatBindingReady(db)))
    throw new AppError('SCHEMA_NOT_MIGRATED', ACCOUNT_TEXT.schemaNotMigrated, 409);
  return db.transaction(async (tx) => {
    const rows = await lockAccounts(tx);
    target(rows, command.username);
    const revoked = await revokeActiveBindings(tx, command.username);
    await tx.run("DELETE FROM sessions WHERE username=? AND channel='miniapp'", [command.username]);
    await audit(tx, command.actor, {
      action: 'account.wechat.unbind',
      targetId: command.username,
      before: null,
      after: {
        username: command.username,
        sessionsRevoked: 'miniapp',
        wechatBindingRevoked: revoked > 0,
      },
    });
    return readAccount(tx, command.username);
  });
}

export async function changeAccountRole(
  db: Database,
  command: AccountCommand & { role: AccountRole },
): Promise<ManagedAccount> {
  return db.transaction(async (tx) => {
    const rows = await lockAccounts(tx);
    const row = target(rows, command.username);
    const current = roleOf(row);
    if (current === command.role) throw new AppError('ACCOUNT_ROLE_UNCHANGED', ACCOUNT_TEXT.roleUnchanged, 409);
    if (current === 'admin' && command.role === 'operator' && row.disabled_at == null && activeAdmins(rows) <= 1)
      throw new AppError('ACCOUNT_LAST_ADMIN', ACCOUNT_TEXT.lastAdmin, 409);
    await tx.run('UPDATE owner SET role=? WHERE username=?', [command.role, command.username]);
    await audit(tx, command.actor, {
      action: 'account.role',
      targetId: command.username,
      before: { username: command.username, role: current },
      after: { username: command.username, role: command.role },
    });
    return readAccount(tx, command.username);
  });
}
