import { Router } from 'express';
import type { Database } from '../../db/mysql.ts';
import { requireChannel } from '../../middleware/http.ts';
import { stockAsOfController } from './as-of-controller.ts';

export function stockAsOfRouter(db: Database, origins: string[]): Router {
  const router = Router();
  const controller = stockAsOfController(db);
  // 与库存列表/报表隔离的只读截止口径；不做当前库存、关账或快照。
  router.get('/stock/as-of', requireChannel('web', origins), controller.read);
  // P17：导出预览（只读，不生成文件、不写审计）；下载带同一 versionToken 校验范围/快照。
  router.get('/stock/as-of/export-preview', requireChannel('web', origins), controller.preview);
  router.get('/stock/as-of/export', requireChannel('web', origins), controller.export);
  // P19：截止型号候选（只读；与关账快照/按流水重算同源；未来日期 422）。
  router.get('/stock/as-of/model-options', requireChannel('web', origins), controller.modelOptions);
  return router;
}
