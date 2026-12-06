import { Router } from 'express';
import type { Database } from '../../db/mysql.ts';
import { requireChannel, requireRole } from '../../middleware/http.ts';
import { tripController } from './controller.ts';

/** P5-1 趟次：Web 开趟/草稿/换车/取消；确认仍走既有 shipments/confirm。 */
export function tripRouter(db: Database, origins: string[]) {
  const router = Router();
  const controller = tripController(db);
  const web = requireChannel('web', origins);
  // P5-2：趟级业务日期更正会移动确认流水归属日，仅管理员。
  const admin = requireRole('admin');
  router.get('/outbound/trip-summaries', web, controller.summary);
  router.get('/outbound/:id/trips', web, controller.list);
  router.post('/outbound/:id/trips', web, controller.start);
  router.get('/outbound/:id/trips/vehicle-changes', web, controller.vehicleChanges);
  router.get('/outbound/:id/trips/:tripId', web, controller.detail);
  router.patch('/outbound/:id/trips/:tripId', web, controller.save);
  router.post('/outbound/:id/trips/:tripId/cancel', web, controller.cancel);
  router.post('/outbound/:id/trips/:tripId/vehicle', web, controller.vehicle);
  router.get('/outbound/:id/trips/:tripId/date-corrections', web, controller.dateCorrections);
  router.post('/outbound/:id/trips/:tripId/date-corrections', web, admin, controller.dateCorrection);
  return router;
}
