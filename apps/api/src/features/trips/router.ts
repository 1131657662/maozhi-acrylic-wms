import { Router } from 'express';
import type { Database } from '../../db/mysql.ts';
import { requireChannel } from '../../middleware/http.ts';
import { tripController } from './controller.ts';

/** P5-1 趟次：Web 开趟/草稿/换车/取消；确认仍走既有 shipments/confirm。 */
export function tripRouter(db: Database, origins: string[]) {
  const router = Router();
  const controller = tripController(db);
  const web = requireChannel('web', origins);
  router.get('/outbound/trip-summaries', web, controller.summary);
  router.get('/outbound/:id/trips', web, controller.list);
  router.post('/outbound/:id/trips', web, controller.start);
  router.get('/outbound/:id/trips/vehicle-changes', web, controller.vehicleChanges);
  router.get('/outbound/:id/trips/:tripId', web, controller.detail);
  router.patch('/outbound/:id/trips/:tripId', web, controller.save);
  router.post('/outbound/:id/trips/:tripId/cancel', web, controller.cancel);
  router.post('/outbound/:id/trips/:tripId/vehicle', web, controller.vehicle);
  return router;
}
