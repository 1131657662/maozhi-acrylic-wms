import { Router } from 'express';
import type { Database } from '../../../db/mysql.ts';
import { requireChannel } from '../../../middleware/http.ts';
import { roughLocationController } from './controller.ts';

export function roughLocationRouter(db: Database, origins: string[]): Router {
  const router = Router(),
    controller = roughLocationController(db),
    web = requireChannel('web', origins);
  router.get('/stock/rough-locations/options', web, controller.options);
  router.patch('/stock/rough-location', web, controller.update);
  return router;
}
