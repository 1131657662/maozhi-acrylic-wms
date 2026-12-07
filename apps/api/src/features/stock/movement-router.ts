import { Router } from 'express';
import { stockMovementQuerySchema, stockOverviewQuerySchema, stockPeekInputSchema } from '@wms/contracts';
import type { Database } from '../../db/mysql.ts';
import { ok, requireChannel } from '../../middleware/http.ts';
import { readStockPeek } from './peek.ts';
import { readStockMovements } from './movements.ts';
import { readStockOverview } from './overview.ts';

export function stockMovementRouter(db: Database, origins: string[]): Router {
  const router = Router();
  // P6-1 概览：单个只读请求、同一快照；严格拒绝未知查询参数。
  router.get('/web/stock/overview', requireChannel('web', origins), async (req, res) => {
    stockOverviewQuerySchema.parse(req.query);
    ok(res, await readStockOverview(db));
  });
  router.post('/stock/peek', requireChannel('web', origins), async (req, res) => {
    ok(res, await readStockPeek(db, stockPeekInputSchema.parse(req.body)));
  });
  router.get('/stock/movements', requireChannel('web', origins), async (req, res) => {
    ok(res, await readStockMovements(db, stockMovementQuerySchema.parse(req.query)));
  });
  return router;
}
