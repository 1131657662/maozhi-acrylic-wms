import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import type { Database } from './db/mysql.ts';
import { authRouter } from './features/auth/router.ts';
import { accountRouter } from './features/auth/account-router.ts';
import { adminAccountRouter } from './features/auth/admin-account-router.ts';
import { miniappRouter } from './features/auth/miniapp-router.ts';
import { miniappReadRouter } from './features/miniapp/read-router.ts';
import { wechatRuntimeFromEnv, type WechatRuntime } from './features/auth/wechat.ts';
import { businessRouter } from './routes.ts';
import { trace, errors, ok } from './middleware/http.ts';
import { AppError } from './shared/errors.ts';
import { beginAuditRequest, retainRequestFailure } from './features/audit/http.ts';
import { JSON_BODY_BYTES, STOCK_PEEK_BODY_LIMIT_BYTES } from '@wms/contracts';
import { maintenanceRouter } from './features/maintenance/router.ts';
import { MaintenanceService } from './features/maintenance/service.ts';
import { messageRouter } from './features/notifications/router.ts';

export const localOrigins = [
  'http://localhost:5174',
  'http://127.0.0.1:5174',
  'http://localhost:5173',
  'http://127.0.0.1:5173',
  'http://localhost:4173',
  'http://127.0.0.1:4173',
  'http://localhost:4310',
  'http://127.0.0.1:4310',
  'http://localhost:4311',
  'http://127.0.0.1:4311',
];

export function createApp(
  db: Database,
  origins: string[] = localOrigins,
  catalogPublishEnabled = process.env.CATALOG_PUBLISH_ENABLED === 'true',
  maintenance = new MaintenanceService(db, undefined),
  wechat: WechatRuntime | null = wechatRuntimeFromEnv(),
): express.Express {
  const app = express();
  app.post(
    [
      '/api/v1/inbound',
      '/api/v1/outbound/:id/scan-records/batch',
      // P23-24（B 决策）：存量映射一次最多 1,000 个动作（契约上限），正常 10KB 体积会在路由前 413；
      // preview/apply 两路径（/master 与 /master-data 两前缀，共 4 条）仅提升到既有 bulk 256KB，
      // 使合法 1,000 动作可提交、1,001 由服务层显式 422 MASTER_OPTION_PLAN_TOO_LARGE 提前拒绝。
      '/api/v1/master/options/legacy/preview',
      '/api/v1/master/options/legacy/apply',
      '/api/v1/master-data/options/legacy/preview',
      '/api/v1/master-data/options/legacy/apply',
    ],
    (_req, res, next) => {
      res.locals.bulkJson = true;
      next();
    },
  );
  app.disable('x-powered-by');
  app.use(
    trace,
    beginAuditRequest,
    helmet(),
    cors({ origin: origins, credentials: true }),
    (req, res, next) => {
      const limit =
        req.path === '/api/v1/web/exports'
          ? JSON_BODY_BYTES.exports
          : req.path === '/api/v1/stock/peek'
            ? STOCK_PEEK_BODY_LIMIT_BYTES
            : res.locals.bulkJson
              ? JSON_BODY_BYTES.bulk
              : JSON_BODY_BYTES.normal;
      express.json({ limit })(req, res, next);
    },
    cookieParser(),
  );
  app.use((req, _res, next) => {
    if (req.get('origin') && !origins.includes(req.get('origin')!))
      throw new AppError('ORIGIN_NOT_ALLOWED', '请求来源不允许', 403);
    next();
  });
  app.get('/api/v1/health', (_req, res) => ok(res, { status: 'ok', mode: 'local-development', database: 'mysql8' }));
  app.use('/api/v1/auth', authRouter(db));
  app.use('/api/v1/me', accountRouter(db, origins));
  app.use('/api/v1/accounts', adminAccountRouter(db, origins));
  app.use('/api/v1/miniapp', miniappRouter(db, wechat));
  app.use('/api/v1/miniapp', miniappReadRouter(db));
  app.use('/api/v1/messages', messageRouter(db, origins));
  app.use('/api/v1/maintenance', maintenanceRouter(db, origins, maintenance));
  app.use('/api/v1', businessRouter(db, origins, catalogPublishEnabled));
  app.use(() => {
    throw new AppError('NOT_FOUND', '接口不存在', 404);
  });
  app.use(retainRequestFailure(db), errors);
  return app;
}
