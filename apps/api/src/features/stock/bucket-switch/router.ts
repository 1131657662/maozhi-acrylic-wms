import { Router } from 'express';
import { z } from 'zod';
import {
  bucketSwitchCellQuerySchema,
  bucketSwitchCreateSchema,
  bucketSwitchPreviewInputSchema,
  bucketSwitchReasonSchema,
  bucketSwitchRetrySchema,
  bucketSwitchRunQuerySchema,
} from '@wms/contracts';
import type { Database } from '../../../db/mysql.ts';
import { actorFrom, ok, requireChannel, requireRole } from '../../../middleware/http.ts';
import { listSwitchCells, previewSwitch } from './cells.ts';
import { createShadowRun } from './shadow.ts';
import { readRunDetailById, readRunList, reconcileRun } from './runs.ts';
import { promoteRun } from './promote.ts';
import { abortRun } from './abort.ts';
import { retryRun } from './takeover.ts';

/** 聚合库存切换：全部为 Web 管理员运维接口（维护页「库存切换」页签）。 */
export function bucketSwitchRouter(db: Database, origins: string[]): Router {
  const router = Router(),
    web = requireChannel('web', origins),
    admin = requireRole('admin');
  const key = (value: string | undefined) => z.uuid().parse(value);
  const id = (value: unknown) => z.uuid().parse(value);
  router.get('/stock/bucket-switch/cells', web, admin, async (req, res) =>
    ok(res, await listSwitchCells(db, bucketSwitchCellQuerySchema.parse(req.query))),
  );
  router.post('/stock/bucket-switch/preview', web, admin, async (req, res) =>
    ok(res, await previewSwitch(db, bucketSwitchPreviewInputSchema.parse(req.body))),
  );
  router.post('/stock/bucket-switch/runs', web, admin, async (req, res) =>
    ok(
      res,
      await createShadowRun(db, bucketSwitchCreateSchema.parse(req.body), key(req.get('idempotency-key')), actorFrom(res)),
    ),
  );
  router.get('/stock/bucket-switch/runs', web, admin, async (req, res) =>
    ok(res, await readRunList(db, bucketSwitchRunQuerySchema.parse(req.query))),
  );
  router.get('/stock/bucket-switch/runs/:id', web, admin, async (req, res) =>
    ok(res, await readRunDetailById(db, id(req.params.id))),
  );
  router.post('/stock/bucket-switch/runs/:id/reconcile', web, admin, async (req, res) =>
    ok(res, await reconcileRun(db, id(req.params.id))),
  );
  router.post('/stock/bucket-switch/runs/:id/promote', web, admin, async (req, res) =>
    ok(
      res,
      await promoteRun(
        db,
        id(req.params.id),
        bucketSwitchReasonSchema.parse(req.body),
        key(req.get('idempotency-key')),
        actorFrom(res),
      ),
    ),
  );
  router.post('/stock/bucket-switch/runs/:id/abort', web, admin, async (req, res) =>
    ok(
      res,
      await abortRun(
        db,
        id(req.params.id),
        bucketSwitchReasonSchema.parse(req.body),
        key(req.get('idempotency-key')),
        actorFrom(res),
      ),
    ),
  );
  router.post('/stock/bucket-switch/runs/:id/retry', web, admin, async (req, res) =>
    ok(
      res,
      await retryRun(
        db,
        id(req.params.id),
        bucketSwitchRetrySchema.parse(req.body),
        key(req.get('idempotency-key')),
        actorFrom(res),
      ),
    ),
  );
  return router;
}
