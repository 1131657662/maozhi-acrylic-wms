import { Router } from 'express';
import type { Database } from '../../db/mysql.ts';
import { requireChannel, requireRole } from '../../middleware/http.ts';
import { exceptionPackageController } from './controller.ts';

export function exceptionPackageRouter(db: Database, origins: string[]): Router {
  const router = Router(),
    controller = exceptionPackageController(db),
    web = requireChannel('web', origins);
  router.use('/exception-packages', web);
  router.get('/exception-packages', controller.list);
  router.post('/exception-packages', controller.create);
  router.post('/exception-packages/:id/void', requireRole('admin'), controller.void);
  return router;
}
