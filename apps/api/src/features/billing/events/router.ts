import { Router } from 'express';
import { billingListQuerySchema } from '@wms/contracts';
import type { Database } from '../../../db/mysql.ts';
import { actorFrom, ok, requireChannel } from '../../../middleware/http.ts';
import { billingReadyFor, idempotencyKey, uuidOrThrow } from '../guards.ts';
import { createFeeEvent } from './create.ts';
import { getFeeEvent, listFeeEvents } from './read.ts';
import { updateFeeEvent } from './update.ts';
import { priceFeeEvent, transferFeeEvent } from './pricing.ts';

export function eventRouter(db: Database, origins: string[]): Router {
  const router = Router();
  const web = requireChannel('web', origins);
  router.get('/fee-events', web, async (req, res) => {
    await billingReadyFor(db);
    const query = billingListQuerySchema.parse(req.query);
    ok(res, await db.readSnapshot((tx) => listFeeEvents(tx, query)));
  });
  router.get('/fee-events/:id', web, async (req, res) => {
    await billingReadyFor(db);
    ok(res, await db.readSnapshot((tx) => getFeeEvent(tx, uuidOrThrow(req.params.id))));
  });
  router.post('/fee-events', web, async (req, res) => {
    await billingReadyFor(db);
    ok(res, await createFeeEvent(db, req.body, idempotencyKey(req), actorFrom(res)));
  });
  router.patch('/fee-events/:id', web, async (req, res) => {
    await billingReadyFor(db);
    const id = uuidOrThrow(req.params.id);
    const key = req.get('idempotency-key') === undefined ? null : idempotencyKey(req);
    ok(res, await updateFeeEvent(db, id, req.body, key, actorFrom(res)));
  });
  router.post('/fee-events/:id/price', web, async (req, res) => {
    await billingReadyFor(db);
    ok(res, await priceFeeEvent(db, uuidOrThrow(req.params.id), req.body, idempotencyKey(req), actorFrom(res)));
  });
  router.post('/fee-events/:id/transfer', web, async (req, res) => {
    await billingReadyFor(db);
    ok(res, await transferFeeEvent(db, uuidOrThrow(req.params.id), req.body, idempotencyKey(req), actorFrom(res)));
  });
  return router;
}
