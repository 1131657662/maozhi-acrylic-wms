import { Router } from 'express';
import { z } from 'zod';
import type { Database } from '../../../db/mysql.ts';
import { actorFrom, ok, requireChannel } from '../../../middleware/http.ts';
import { billingReadyFor, idempotencyKey, uuidOrThrow } from '../guards.ts';
import { listContainerCharges } from './read.ts';
import { assignContainerWarehouse } from './assign.ts';

const dateOpt = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional();
export function containerRouter(db: Database, origins: string[]): Router {
  const router = Router();
  const web = requireChannel('web', origins);
  router.get('/container-charges', web, async (req, res) => {
    await billingReadyFor(db);
    const query = z.strictObject({
      ownerCode: z.string().trim().max(80).optional(), fromDate: dateOpt, toDate: dateOpt,
      status: z.enum(['pending_designation', 'invalid_type', 'pending_price', 'priced', 'billed']).optional(),
      page: z.coerce.number().int().min(1).max(10000).default(1),
      pageSize: z.coerce.number().int().min(1).max(100).default(20),
    }).parse(req.query);
    ok(res, await db.readSnapshot((tx) => listContainerCharges(tx, query)));
  });
  router.post('/container-charges/:id/assign-warehouse', web, async (req, res) => {
    await billingReadyFor(db);
    ok(res, await assignContainerWarehouse(db, uuidOrThrow(req.params.id), req.body, idempotencyKey(req), actorFrom(res)));
  });
  return router;
}
