import { Router } from 'express';
import { z } from 'zod';
import { accountCreateSchema, accountPasswordResetSchema, accountRoleInputSchema } from '@wms/contracts';
import type { Database } from '../../db/mysql.ts';
import { actorFrom, ok, requireAuth, requireChannel, requireRole } from '../../middleware/http.ts';
import { readAccounts } from './admin-accounts.ts';
import {
  changeAccountRole,
  createAccount,
  disableAccount,
  enableAccount,
  resetAccountPassword,
  unbindAccountWechat,
} from './admin-account-commands.ts';

const usernameParam = z.string().trim().min(1).max(80);

/**
 * 基础多用户（041）账号管理：仅管理员（admin）可调用。
 * 停用/重置密码会删除目标账号的全部会话；t2 复用 requireRole('admin') 守卫业务写入口。
 */
export function adminAccountRouter(db: Database, origins: string[]): Router {
  const router = Router();
  router.use(requireAuth(db), requireChannel('web', origins), requireRole('admin'));
  router.get('/', async (_req, res) => ok(res, await readAccounts(db)));
  router.post('/', async (req, res) => {
    const input = accountCreateSchema.parse(req.body);
    ok(res, await createAccount(db, { input, actor: actorFrom(res) }));
  });
  router.patch('/:username', async (req, res) => {
    const { role } = accountRoleInputSchema.parse(req.body);
    ok(
      res,
      await changeAccountRole(db, {
        username: usernameParam.parse(req.params.username),
        role,
        actor: actorFrom(res),
      }),
    );
  });
  router.post('/:username/disable', async (req, res) => {
    ok(
      res,
      await disableAccount(db, { username: usernameParam.parse(req.params.username), actor: actorFrom(res) }),
    );
  });
  router.post('/:username/enable', async (req, res) => {
    ok(
      res,
      await enableAccount(db, { username: usernameParam.parse(req.params.username), actor: actorFrom(res) }),
    );
  });
  router.post('/:username/reset-password', async (req, res) => {
    const actor = actorFrom(res);
    const username = usernameParam.parse(req.params.username);
    const { password } = accountPasswordResetSchema.parse(req.body);
    const account = await resetAccountPassword(db, { username, input: { password }, actor });
    // 管理员重置自己的密码时同样会撤销会话，顺手清掉当前 Cookie。
    if (username === actor.username) res.clearCookie('wms_session', { path: '/api' });
    ok(res, account);
  });
  router.post('/:username/unbind-wechat', async (req, res) => {
    ok(
      res,
      await unbindAccountWechat(db, {
        username: usernameParam.parse(req.params.username),
        actor: actorFrom(res),
      }),
    );
  });
  return router;
}
