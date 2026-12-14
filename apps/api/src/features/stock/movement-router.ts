import { Router } from 'express';
import { z } from 'zod';
import {
  stockMovementQuerySchema,
  stockOverviewQuerySchema,
  stockPeekInputSchema,
  stockProductDetailQuerySchema,
  stockWarehouseDetailQuerySchema,
} from '@wms/contracts';
import type { Database } from '../../db/mysql.ts';
import { ok, requireChannel } from '../../middleware/http.ts';
import { readStockPeek } from './peek.ts';
import { readStockMovements } from './movements.ts';
import { readStockOverview } from './overview.ts';
import { readStockProductDetail } from './product-detail.ts';
import { readStockWarehouseDetail } from './warehouse-detail.ts';

const detailCode = (value: unknown) => z.string().trim().min(1).max(80).parse(value);

export function stockMovementRouter(db: Database, origins: string[]): Router {
  const router = Router();
  // P6-1 概览：单个只读请求、同一快照；严格拒绝未知查询参数。
  router.get('/web/stock/overview', requireChannel('web', origins), async (req, res) => {
    const query = stockOverviewQuerySchema.parse(req.query);
    ok(res, await readStockOverview(db, query));
  });
  router.post('/stock/peek', requireChannel('web', origins), async (req, res) => {
    ok(res, await readStockPeek(db, stockPeekInputSchema.parse(req.body)));
  });
  router.get('/stock/movements', requireChannel('web', origins), async (req, res) => {
    ok(res, await readStockMovements(db, stockMovementQuerySchema.parse(req.query)));
  });
  // P6-5 两个隐藏详情的只读接口；严格拒绝未知查询参数，404 由服务层按业务码返回。
  router.get('/web/stock/warehouses/:code', requireChannel('web', origins), async (req, res) => {
    const query = stockWarehouseDetailQuerySchema.parse(req.query);
    ok(res, await readStockWarehouseDetail(db, detailCode(req.params.code), query));
  });
  router.get('/web/stock/products/:code', requireChannel('web', origins), async (req, res) => {
    const query = stockProductDetailQuerySchema.parse(req.query);
    ok(res, await readStockProductDetail(db, detailCode(req.params.code), query));
  });
  return router;
}
