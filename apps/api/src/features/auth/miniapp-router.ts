import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import {
  ACCOUNT_TEXT,
  AUTH_POLICY,
  AUTH_TEXT,
  MINIAPP_TEXT,
  miniappBindSchema,
  miniappLoginSchema,
} from '@wms/contracts';
import type { Database } from '../../db/mysql.ts';
import { wechatBindingReady } from '../../db/schema-support.ts';
import { actorFrom, ok, requireAuth, requireChannel, tokenFrom } from '../../middleware/http.ts';
import { AppError } from '../../shared/errors.ts';
import { bindMiniapp, miniappLogin, unbindMiniapp } from './miniapp-commands.ts';
import type { WechatRuntime } from './wechat.ts';

function loginLimiter() {
  return rateLimit({
    windowMs: AUTH_POLICY.httpWindowMs,
    limit: AUTH_POLICY.httpLimit,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: (_req, _res, next) => next(new AppError('RATE_LIMITED', AUTH_TEXT.rateLimited, 429)),
  });
}

async function schemaNotMigrated(db: Database): Promise<void> {
  if (!(await wechatBindingReady(db)))
    throw new AppError('SCHEMA_NOT_MIGRATED', ACCOUNT_TEXT.schemaNotMigrated, 409);
}

function configured(runtime: WechatRuntime | null): WechatRuntime {
  if (!runtime) throw new AppError('WECHAT_NOT_CONFIGURED', MINIAPP_TEXT.notConfigured, 503);
  return runtime;
}

/** P12-1 小程序服务端登录/绑定/解绑；P12-4 端侧冻结，本批只提供接口与审计。 */
export function miniappRouter(db: Database, runtime: WechatRuntime | null): Router {
  const router = Router();
  const limiter = loginLimiter();
  router.post('/login', limiter, async (req, res) => {
    await schemaNotMigrated(db);
    const input = miniappLoginSchema.parse(req.body);
    ok(res, await miniappLogin(db, input, String(res.locals.traceId), configured(runtime)));
  });
  router.post('/bind', limiter, async (req, res) => {
    await schemaNotMigrated(db);
    const input = miniappBindSchema.parse(req.body);
    ok(res, await bindMiniapp(db, input, String(res.locals.traceId), configured(runtime)));
  });
  router.post('/unbind', requireAuth(db), requireChannel('miniapp', []), async (req, res) => {
    await schemaNotMigrated(db);
    await unbindMiniapp(db, { token: tokenFrom(req), actor: actorFrom(res) });
    ok(res, null);
  });
  return router;
}
