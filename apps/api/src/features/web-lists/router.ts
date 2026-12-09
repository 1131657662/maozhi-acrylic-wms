import { Router } from 'express';
import { batchPreviewCommandSchema } from '@wms/contracts';
import type { Database } from '../../db/mysql.ts';
import { ok, requireChannel, requireRole } from '../../middleware/http.ts';
import { webListController } from './controller.ts';
import { executeBatchPreview } from './batch-preview.ts';

export function webListRouter(db: Database, origins: string[]): Router {
  const router = Router();
  const controller = webListController(db);
  router.use('/web/lists', requireChannel('web', origins));
  router.get('/web/lists/inbound', controller.inbound);
  router.get('/web/lists/outbound', controller.outbound);
  router.get('/web/lists/stock', controller.stock);
  router.get('/web/lists/:kind/statuses', controller.statuses);
  // P8-L：批量撤销前一次只读预览，与批量撤销同一 web + admin 边界；不写库存/审计。
  router.post(
    '/web/lifecycle/batch-preview',
    requireChannel('web', origins),
    requireRole('admin'),
    async (req, res) => {
      const input = batchPreviewCommandSchema.parse(req.body);
      ok(res, await db.readSnapshot((tx) => executeBatchPreview(tx, input)));
    },
  );
  return router;
}
