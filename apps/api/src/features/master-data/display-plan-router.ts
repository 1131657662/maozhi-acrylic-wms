import { Router } from 'express';
import { z } from 'zod';
import { sessionSchema, stockDisplayPlanCopy, stockDisplayPlanQuerySchema } from '@wms/contracts';
import type { Database } from '../../db/mysql.ts';
import { actorFrom, ok, requireChannel } from '../../middleware/http.ts';
import { AppError } from '../../shared/errors.ts';
import { getStockDisplayPlan, saveStockDisplayPlan } from './display-plan-service.ts';

/**
 * P19 通用显示方案 API（`/stock/display-plan`）：
 * - GET：Web 登录可读（管理员与仓管员同一只读口径）；
 * - PUT：仅管理员；使用独立错误码 DISPLAY_PLAN_FORBIDDEN（不新增权限点/角色，沿用 admin）。
 */
export function stockDisplayPlanRouter(db: Database, origins: string[]): Router {
  const router = Router();
  const web = requireChannel('web', origins);
  router.get('/stock/display-plan', web, async (req, res) => {
    const query = stockDisplayPlanQuerySchema.parse(req.query);
    ok(res, await db.readSnapshot((tx) => getStockDisplayPlan(tx, query)));
  });
  router.put('/stock/display-plan', web, async (req, res) => {
    // 先判角色再解析正文：仓管员无论正文是否合法都得到 403 DISPLAY_PLAN_FORBIDDEN。
    if (sessionSchema.parse(res.locals.session).role !== 'admin')
      throw new AppError('DISPLAY_PLAN_FORBIDDEN', stockDisplayPlanCopy.forbidden, 403);
    const key = z.uuid().parse(req.get('idempotency-key'));
    ok(res, await saveStockDisplayPlan(db, { input: req.body, key, actor: actorFrom(res) }));
  });
  return router;
}
