import { Router } from 'express';
import type { Database } from '../../db/mysql.ts';
import { requireChannel } from '../../middleware/http.ts';
import { cycleCountController } from './controller.ts';

export function cycleCountRouter(db: Database, origins: string[]): Router {
  const router = Router(),
    controller = cycleCountController(db),
    web = requireChannel('web', origins);
  router.use('/cycle-counts', web);
  router.get('/cycle-counts', controller.list);
  router.get('/cycle-counts/due', controller.due);
  router.post('/cycle-counts', controller.create);
  router.get('/cycle-counts/:id', controller.detail);
  router.get('/cycle-counts/:id/lines', controller.lines);
  router.get('/cycle-counts/:id/lines/by-key', controller.lineByKey);
  router.get('/cycle-counts/:id/preview', controller.preview);
  router.put('/cycle-counts/:id/readings', controller.saveReading);
  router.put('/cycle-counts/:id/bucket-readings', controller.saveBucketReading);
  router.post('/cycle-counts/:id/post', controller.post);
  router.post('/cycle-counts/:id/void', controller.void);
  return router;
}
