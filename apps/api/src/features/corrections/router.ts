import { Router } from 'express';
import type { Database } from '../../db/mysql.ts';
import { requireChannel, requireRole } from '../../middleware/http.ts';
import { correctionController } from './controller.ts';

export function correctionRouter(db: Database, origins: string[]): Router {
  const router = Router(),
    controller = correctionController(db),
    web = requireChannel('web', origins),
    // 数量更正与未入账改业务日期属于纠正动作，仅管理员（041 角色矩阵）。
    admin = requireRole('admin');
  router.post('/:kind/:id/corrections', web, admin, controller.create);
  router.get('/:kind/:id/corrections', web, controller.list);
  router.get('/corrections/:id', web, controller.detail);
  router.patch('/:kind/:id/business-date', web, admin, controller.date);
  return router;
}
