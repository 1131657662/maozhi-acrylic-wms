import { Router } from 'express';
import type { Database } from '../../db/mysql.ts';
import { requireChannel } from '../../middleware/http.ts';
import { stockAsOfController } from './as-of-controller.ts';

export function stockAsOfRouter(db: Database, origins: string[]): Router {
  const router = Router();
  const controller = stockAsOfController(db);
  // 与库存列表/报表隔离的只读截止口径；不做当前库存、关账或快照。
  router.get('/stock/as-of', requireChannel('web', origins), controller.read);
  router.get('/stock/as-of/export', requireChannel('web', origins), controller.export);
  return router;
}
