import { Router } from 'express';
import { z } from 'zod';
import type { Database } from '../../db/mysql.ts';
import { actorFrom, ok, requireRole } from '../../middleware/http.ts';
import { createBatch, listBatches, readBatch, updateBatch } from './service.ts';

/** 批次主数据（P2-2）：列表/建档/编辑/停用；不提供物理删除，也不写单据行。写操作仅管理员（041）。 */
export function batchRouter(db: Database): Router {
  const router = Router(),
    admin = requireRole('admin');
  router.get('/', async (req, res) => ok(res, await listBatches(db, req.query)));
  router.get('/:id', async (req, res) => ok(res, await readBatch(db, z.uuid().parse(req.params.id))));
  router.post('/', admin, async (req, res) =>
    ok(
      res,
      await createBatch(
        db,
        req.body,
        actorFrom(res),
        z.uuid().optional().parse(req.get('idempotency-key')),
      ),
    ),
  );
  router.patch('/:id', admin, async (req, res) =>
    ok(res, await updateBatch(db, z.uuid().parse(req.params.id), req.body, actorFrom(res))),
  );
  return router;
}
