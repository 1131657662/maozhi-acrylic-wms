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
import { jsonBodyLimitBytes, shouldDeferJsonParsing } from '@wms/contracts';
import { maintenanceRouter } from './features/maintenance/router.ts';
import { MaintenanceService } from './features/maintenance/service.ts';
import { messageRouter } from './features/notifications/router.ts';
import type { PrintRuntime } from './features/print/runtime.ts';
import {
  LargeBodyGate,
  createBucketCommandBodyMiddleware,
  type LargeBodyGuardPolicy,
} from './middleware/body-limits.ts';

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
  printRuntime?: PrintRuntime,
  largeBodyPolicy: Partial<LargeBodyGuardPolicy> = {},
): express.Express {
  const app = express();
  const largeBodyGate = new LargeBodyGate(largeBodyPolicy);
  app.locals.largeBodyGate = largeBodyGate;
  app.disable('x-powered-by');
  app.use(
    trace,
    beginAuditRequest,
    helmet(),
    cors({ origin: origins, credentials: true }),
    (req, res, next) => {
      // R1-14：按端点显式白名单归类上限（单一事实源，未知路由保持 normal，不全局放大）。
      // R1-ER-02：bucketCommand 192MiB 延迟到 businessRouter 认证/渠道/角色校验后解析；
      // 其他路由（normal/plan/inbound/workList/bulk/exports/stockPeek）保持此前的解析位置与上限。
      if (shouldDeferJsonParsing(req.method, req.path)) {
        next();
        return;
      }
      express.json({ limit: jsonBodyLimitBytes(req.method, req.path) })(req, res, next);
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
  const bucketCommandBody = createBucketCommandBodyMiddleware(origins, largeBodyGate);
  app.use('/api/v1', businessRouter(db, origins, catalogPublishEnabled, printRuntime, bucketCommandBody));
  app.use(() => {
    throw new AppError('NOT_FOUND', '请求的服务不存在，请确认地址后重试。', 404);
  });
  app.use(retainRequestFailure(db), errors);
  return app;
}
