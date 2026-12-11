import { Router } from 'express';
import { z } from 'zod';
import type { Database } from '../../../db/mysql.ts';
import { actorFrom, ok, requireRole } from '../../../middleware/http.ts';
import {
  createMasterOption,
  listMasterOptions,
  updateMasterOption,
} from './service.ts';
import { applyLegacyOptionMapping, listLegacyOptionValues, previewLegacyOptionMapping } from './legacy.ts';

/**
 * P11-2 业务字典（挂在 /master/options，注册在 /:catalog 之前）：
 * 读登录态（operator 可读），写仅 admin；无删除接口——被引用只能停用。
 * 存量映射是独立 admin 动作：列表 → 预览 → 应用，均不自动合并。
 */
export function masterOptionsRouter(db: Database): Router {
  const router = Router(),
    admin = requireRole('admin');
  router.get('/legacy', async (_req, res) => ok(res, await listLegacyOptionValues(db)));
  router.post('/legacy/preview', admin, async (req, res) =>
    ok(res, await previewLegacyOptionMapping(db, req.body)),
  );
  router.post('/legacy/apply', admin, async (req, res) =>
    ok(res, await applyLegacyOptionMapping(db, req.body, actorFrom(res))),
  );
  router.get('/', async (req, res) => ok(res, await listMasterOptions(db, req.query)));
  router.post('/', admin, async (req, res) => ok(res, await createMasterOption(db, req.body, actorFrom(res))));
  router.put('/:id', admin, async (req, res) =>
    ok(res, await updateMasterOption(db, z.uuid().parse(req.params.id), req.body, actorFrom(res), 'put')),
  );
  router.patch('/:id', admin, async (req, res) =>
    ok(res, await updateMasterOption(db, z.uuid().parse(req.params.id), req.body, actorFrom(res), 'patch')),
  );
  return router;
}
