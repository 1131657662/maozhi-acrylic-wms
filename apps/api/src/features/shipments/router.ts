import { Router } from 'express';
import type { Database } from '../../db/mysql.ts';
import { requireChannel, requireRole } from '../../middleware/http.ts';
import { shipmentController } from './controller.ts';

export function shipmentRouter(db: Database, origins: string[]) {
  const router = Router(),
    controller = shipmentController(db),
    web = requireChannel('web', origins);
  router.get('/outbound/:id/shipments', web, controller.list);
  router.get('/outbound/:id/bucket-options', web, controller.bucketOptions);
  router.post('/outbound/:id/shipments', web, controller.create);
  router.post('/outbound/:id/confirm', web, controller.create);
  router.post('/outbound/:id/complete', web, controller.complete);
  // 短关会改变未发数量与单据结论，仅管理员（041 角色矩阵）；确认/完成发货仍对仓管员开放。
  router.post('/outbound/:id/short-close', web, requireRole('admin'), controller.shortClose);
  router.patch('/outbound/:id/plan', web, controller.plan);
  return router;
}
