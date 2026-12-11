import bcrypt from 'bcryptjs';
import {
  ACCOUNT_TEXT,
  AUTH_TEXT,
  MINIAPP_TEXT,
  type MiniappBindInput,
  type MiniappLoginInput,
} from '@wms/contracts';
import type { Database, Row } from '../../db/mysql.ts';
import { wechatBindingReady } from '../../db/schema-support.ts';
import { audit, type Actor } from '../../shared/audit.ts';
import { AppError } from '../../shared/errors.ts';
import type { LoginResult } from './login.ts';
import { issueSession } from './session-issue.ts';
import { lockAuthenticated } from './session.ts';
import { openidHash, type WechatRuntime } from './wechat.ts';
import {
  activateBinding,
  findActiveBindingByOpenid,
  findBindingForOwner,
  revokeActiveBindings,
  touchBindingLogin,
} from './wechat-bindings.ts';

function schemaNotMigrated(): AppError {
  return new AppError('SCHEMA_NOT_MIGRATED', ACCOUNT_TEXT.schemaNotMigrated, 409);
}

function invalidCredentials(): AppError {
  return new AppError('INVALID_CREDENTIALS', AUTH_TEXT.invalidCredentials, 401);
}

function duplicate(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === 'ER_DUP_ENTRY';
}

function roleOf(owner: Row): 'admin' | 'operator' {
  return owner.role === 'operator' ? 'operator' : 'admin';
}

async function ensureBindingReady(db: Database): Promise<void> {
  if (!(await wechatBindingReady(db))) throw schemaNotMigrated();
}

/** 已绑定 OpenID 静默登录：不校验密码，但仍校验停用与 epoch 签发。 */
export async function miniappLogin(
  db: Database,
  input: MiniappLoginInput,
  traceId: string,
  runtime: WechatRuntime,
): Promise<LoginResult> {
  await ensureBindingReady(db);
  const openid = await runtime.client.code2Session(input.code);
  const hash = openidHash(runtime, openid);
  return db.transaction(async (tx) => {
    const binding = await findActiveBindingByOpenid(tx, runtime.appid, hash, true);
    if (!binding) throw new AppError('MINIAPP_BIND_REQUIRED', MINIAPP_TEXT.bindRequired, 409);
    const username = String(binding.owner_id);
    const owner = await tx.get('SELECT * FROM owner WHERE username=? FOR UPDATE', [username]);
    if (!owner) throw new AppError('UNAUTHORIZED', AUTH_TEXT.unauthorized, 401);
    if (owner.disabled_at != null) throw new AppError('ACCOUNT_DISABLED', AUTH_TEXT.disabled, 403);
    const now = Date.now();
    const token = await issueSession(tx, {
      username,
      channel: 'miniapp',
      epoch: Number(owner.auth_epoch),
      now,
    });
    await touchBindingLogin(tx, String(binding.id), now);
    await audit(tx, { username, channel: 'miniapp', traceId }, {
      action: 'auth.login',
      targetId: username,
      before: null,
      after: { channel: 'miniapp', method: 'wechat', role: roleOf(owner) },
    });
    return { username, channel: 'miniapp', role: roleOf(owner), token, passwordChangeRecommended: false };
  });
}

/** 首次绑定/重新绑定：同账号同 appid 复用原行；OpenID 冲突不自动覆盖。 */
export async function bindMiniapp(
  db: Database,
  input: MiniappBindInput,
  traceId: string,
  runtime: WechatRuntime,
): Promise<LoginResult> {
  await ensureBindingReady(db);
  const openid = await runtime.client.code2Session(input.code);
  const hash = openidHash(runtime, openid);
  try {
    return await db.transaction(async (tx) => {
      const owner = await tx.get('SELECT * FROM owner WHERE username=? FOR UPDATE', [input.username]);
      if (!owner || !(await bcrypt.compare(input.password, String(owner.password_hash))))
        throw invalidCredentials();
      if (owner.disabled_at != null) throw new AppError('ACCOUNT_DISABLED', AUTH_TEXT.disabled, 403);
      const other = await findActiveBindingByOpenid(tx, runtime.appid, hash, true);
      if (other && other.owner_id !== input.username)
        throw new AppError('WECHAT_ALREADY_BOUND', MINIAPP_TEXT.wechatAlreadyBound, 409);
      const existing = await findBindingForOwner(tx, input.username, runtime.appid, true);
      if (existing?.status === 'active' && existing.openid_hash !== hash)
        throw new AppError('ACCOUNT_ALREADY_BOUND', MINIAPP_TEXT.accountAlreadyBound, 409);
      const now = Date.now();
      await activateBinding(tx, {
        ownerId: input.username,
        appid: runtime.appid,
        openidHash: hash,
        existing,
        now,
      });
      const token = await issueSession(tx, {
        username: input.username,
        channel: 'miniapp',
        epoch: Number(owner.auth_epoch),
        now,
      });
      await audit(tx, { username: input.username, channel: 'miniapp', traceId }, {
        action: 'account.wechat.bind',
        targetId: input.username,
        before: null,
        after: { username: input.username, appid: runtime.appid, method: 'wechat' },
      });
      await audit(tx, { username: input.username, channel: 'miniapp', traceId }, {
        action: 'auth.login',
        targetId: input.username,
        before: null,
        after: { channel: 'miniapp', method: 'wechat', role: roleOf(owner) },
      });
      return {
        username: input.username,
        channel: 'miniapp' as const,
        role: roleOf(owner),
        token,
        passwordChangeRecommended: false,
      };
    });
  } catch (error) {
    // 并发绑定同一 OpenID 由 UNIQUE(appid,openid_hash) 兜底，仍返回明确中文冲突。
    if (duplicate(error)) throw new AppError('WECHAT_ALREADY_BOUND', MINIAPP_TEXT.wechatAlreadyBound, 409);
    throw error;
  }
}

/** 本人解绑：只撤销绑定与该账号 miniapp 会话，不影响 Web/PDA 会话。 */
export async function unbindMiniapp(db: Database, command: { token: string; actor: Actor }): Promise<void> {
  await ensureBindingReady(db);
  await db.transaction(async (tx) => {
    const { owner } = await lockAuthenticated(tx, command.token);
    const username = String(owner.username);
    const revoked = await revokeActiveBindings(tx, username);
    await tx.run("DELETE FROM sessions WHERE username=? AND channel='miniapp'", [username]);
    await audit(tx, command.actor, {
      action: 'account.wechat.unbind',
      targetId: username,
      before: null,
      after: { username, sessionsRevoked: 'miniapp', wechatBindingRevoked: revoked > 0 },
    });
  });
}
