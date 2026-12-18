import { Router } from 'express';
import type { RequestHandler } from 'express';
import type { Database } from '../../db/mysql.ts';
import { requireChannel } from '../../middleware/http.ts';
import { sessionSchema } from '@wms/contracts';
import { AppError } from '../../shared/errors.ts';
import { outboundChangeController } from './change-controller.ts';

/**
 * P5-1 计划变更、结束行待发、006 待归行与归行；计划变更/结束行/归行/撤回为 Web 入口。
 * P24：设备在线渠道（pda/miniapp）可登记与回读本单本趟“待对应计划行”（临时换规格），不确认库存；
 * Web 仍保持同源写校验。
 */
export function outboundChangeRouter(db: Database, origins: string[]) {
  const router = Router();
  const controller = outboundChangeController(db);
  const web = requireChannel('web', origins);
  const pendingChannel: RequestHandler = (req, res, next) => {
    const session = sessionSchema.parse(res.locals.session);
    if (
      session.channel === 'web' &&
      ((!['GET', 'HEAD'].includes(req.method) && !origins.includes(req.get('origin') ?? '')) ||
        req.headers.authorization)
    )
      throw new AppError('ORIGIN_NOT_ALLOWED', 'Web 写操作需要同源会话', 403);
    next();
  };
  router.post('/outbound/:id/plan-changes', web, controller.planChange);
  router.post('/outbound/:id/lines/:lineId/end-pending', web, controller.endPending);
  router.get('/outbound/:id/trips/:tripId/pending-items', pendingChannel, controller.pendingList);
  router.post('/outbound/:id/trips/:tripId/pending-items', pendingChannel, controller.pendingAdd);
  router.post('/outbound/:id/trips/:tripId/pending-items/:itemId/assign', web, controller.pendingAssign);
  router.post('/outbound/:id/trips/:tripId/pending-items/:itemId/revoke', web, controller.pendingRevoke);
  return router;
}
