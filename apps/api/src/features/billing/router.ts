import { Router } from 'express';
import type { Database } from '../../db/mysql.ts';
import { requireChannel } from '../../middleware/http.ts';
import { configRouter } from './config/router.ts';
import { baselineRouter } from './baselines/router.ts';
import { eventRouter } from './events/router.ts';
import { containerRouter } from './containers/router.ts';
import { settlementRouter } from './settlement/router.ts';
import { invoiceRouter } from './invoices/router.ts';

export function billingRouter(db: Database, origins: string[]): Router {
  const router = Router();
  router.use(requireChannel('web', origins));
  router.use(configRouter(db, origins));
  router.use(baselineRouter(db, origins));
  router.use(eventRouter(db, origins));
  router.use(containerRouter(db, origins));
  router.use(settlementRouter(db, origins));
  router.use(invoiceRouter(db, origins));
  return router;
}
