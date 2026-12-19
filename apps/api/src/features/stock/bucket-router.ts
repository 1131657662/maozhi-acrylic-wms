import { Router } from 'express';
import { stockBucketQuerySchema } from '@wms/contracts';
import type { Database } from '../../db/mysql.ts';
import { ok, requireWebOrMiniapp } from '../../middleware/http.ts';
import { readStockBuckets } from './buckets.ts';

export function stockBucketRouter(db: Database, origins: string[]): Router {
  const router = Router();
  // P13-WX：仅该只读 GET 对 miniapp 开放；Web 原行为保持，pda 仍 403，所有库存写/调整仍 web-only。
  router.get('/stock/buckets', requireWebOrMiniapp(origins), async (req, res) =>
    ok(res, await readStockBuckets(db, stockBucketQuerySchema.parse(req.query))),
  );
  return router;
}
