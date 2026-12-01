import { Router } from 'express';
import { z } from 'zod';
import { accountingPeriodListQuerySchema, periodOf, shanghaiToday } from '@wms/contracts';
import type { Database } from '../../db/mysql.ts';
import { actorFrom, ok, requireChannel, requireRole } from '../../middleware/http.ts';
import { closeAccountingPeriod, reopenAccountingPeriod } from './commands.ts';
import { parseAccountingPeriod } from './period.ts';
import { readAccountingPeriod, readAccountingPeriods } from './read.ts';

export function accountingPeriodRouter(db: Database, origins: string[]): Router {
  const router = Router(),
    web = requireChannel('web', origins),
    // 关账/重开改变会计期间状态，仅管理员（041 角色矩阵）；期间查询保持所有角色可用。
    admin = requireRole('admin');
  const key = (value: string | undefined) => z.uuid().parse(value);
  router.get('/accounting-periods', web, async (req, res) =>
    ok(
      res,
      await db.readSnapshot((tx) => readAccountingPeriods(tx, accountingPeriodListQuerySchema.parse(req.query))),
    ),
  );
  // 必须在 /:period 之前注册，避免 current 被当成月份参数。
  router.get('/accounting-periods/current', web, async (_req, res) =>
    ok(
      res,
      await db.readSnapshot((tx) => readAccountingPeriod(tx, periodOf(shanghaiToday()))),
    ),
  );
  router.get('/accounting-periods/:period', web, async (req, res) => {
    const period = parseAccountingPeriod(req.params.period);
    ok(res, await db.readSnapshot((tx) => readAccountingPeriod(tx, period)));
  });
  router.post('/accounting-periods/:period/close', web, admin, async (req, res) => {
    const period = parseAccountingPeriod(req.params.period);
    ok(res, await closeAccountingPeriod(db, { period, key: key(req.get('idempotency-key')), actor: actorFrom(res) }));
  });
  router.post('/accounting-periods/:period/reopen', web, admin, async (req, res) => {
    const period = parseAccountingPeriod(req.params.period);
    ok(
      res,
      await reopenAccountingPeriod(db, {
        period,
        input: req.body,
        key: key(req.get('idempotency-key')),
        actor: actorFrom(res),
      }),
    );
  });
  return router;
}
