import { Router } from 'express';
import type { Database } from '../../db/mysql.ts';
import { requireChannel } from '../../middleware/http.ts';
import { outboundChangeController } from './change-controller.ts';

/** P5-1 计划变更、结束行待发、006 待归行与归行；均为 Web 入口。 */
export function outboundChangeRouter(db: Database, origins: string[]) {
  const router = Router();
  const controller = outboundChangeController(db);
  const web = requireChannel('web', origins);
  router.post('/outbound/:id/plan-changes', web, controller.planChange);
  router.post('/outbound/:id/lines/:lineId/end-pending', web, controller.endPending);
  router.get('/outbound/:id/trips/:tripId/pending-items', web, controller.pendingList);
  router.post('/outbound/:id/trips/:tripId/pending-items', web, controller.pendingAdd);
  router.post('/outbound/:id/trips/:tripId/pending-items/:itemId/assign', web, controller.pendingAssign);
  router.post('/outbound/:id/trips/:tripId/pending-items/:itemId/revoke', web, controller.pendingRevoke);
  return router;
}
