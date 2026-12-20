import { Router } from 'express';
import type { Database } from '../../../db/mysql.ts';
import { ok, requireChannel } from '../../../middleware/http.ts';
import { billingReadyFor } from '../guards.ts';
import { previewBilling } from './service.ts';

export function settlementRouter(db: Database, origins: string[]): Router {
  const router = Router();
  router.post('/settlement/preview', requireChannel('web', origins), async (req, res) => {
    await billingReadyFor(db);
    ok(res, await db.readSnapshot((tx) => previewBilling(tx, req.body)));
  });
  return router;
}
