import { Router } from 'express';
import type { Database } from '../../db/mysql.ts';
import { requireChannel, requireRole } from '../../middleware/http.ts';
import { maintenanceController } from './controller.ts';
import { maintenanceAuth } from './auth.ts';
import { MaintenanceService } from './service.ts';

export function maintenanceRouter(db: Database, origins: string[], service: MaintenanceService): Router {
  const router = Router(),
    controller = maintenanceController(service);
  router.use((_req, res, next) => {
    res.set('Cache-Control', 'private, no-store');
    next();
  });
  // 备份/恢复/保留/下载属于系统维护，仅管理员（041 角色矩阵）。
  router.use(maintenanceAuth(db), requireChannel('web', origins), requireRole('admin'));
  router.post('/backups', controller.create!);
  router.post('/restores', controller.restore!);
  router.get('/restores/:id', controller.restoreDetail!);
  router.get('/jobs', controller.jobs!);
  router.get('/artifacts', controller.artifacts!);
  router.get('/artifacts/:id/download', controller.download!);
  router.post('/retention', controller.retention!);
  router.get('/health', controller.health!);
  return router;
}
