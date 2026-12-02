import { Router } from 'express';
import { stockBucketQuerySchema } from '@wms/contracts';
import type { Database } from '../../db/mysql.ts';
import { ok, requireChannel } from '../../middleware/http.ts';
import { readStockBuckets } from './buckets.ts';

export function stockBucketRouter(db: Database, origins: string[]): Router {
  const router = Router();
  router.get('/stock/buckets', requireChannel('web', origins), async (req, res) =>
    ok(res, await readStockBuckets(db, stockBucketQuerySchema.parse(req.query))),
  );
  return router;
}
