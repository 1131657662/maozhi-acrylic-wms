import { Router } from 'express';
import { z } from 'zod';
import type { Database } from '../../db/mysql.ts';
import { actorFrom, ok, requireRole } from '../../middleware/http.ts';
import { kickCustomFieldBackfill, retryCustomFieldBackfill } from './backfill.ts';
import { exportCustomFields } from './export.ts';
import { listCustomFieldIndexStatus } from './read.ts';
import { createCustomField, listCustomFields, readCustomField, updateCustomField } from './service.ts';

/**
 * 自定义字段定义（P2-3）与搜索索引（P2-5）：定义列表/筛选/新增/编辑/启停、索引回填状态与手动重试。
 * 没有物理删除路由；定义是全局一套，不按货主拆分。字段值与索引只写 `custom_fields`/`custom_field_index`，
 * 不碰库存、流水、单据状态。
 */
export function customFieldRouter(db: Database): Router {
  const router = Router(),
    // 字段定义与索引回填属于配置，仅管理员（041 角色矩阵）；读取/索引状态对所有角色可用。
    admin = requireRole('admin');
  // 固定路径必须先于 /:id 注册，否则会被当成 UUID 校验而 422。
  router.get('/export', async (req, res) => {
    const file = await exportCustomFields(db, req.query);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(file.fileName)}`);
    res.send(file.body);
  });
  // 可搜索字段 + 回填状态（P2-5）：Web 筛选抽屉据此置灰/显示进度；顺手推进排队中的回填。
  router.get('/index-status', async (req, res) => {
    kickCustomFieldBackfill(db);
    ok(res, await listCustomFieldIndexStatus(db, req.query));
  });
  router.get('/', async (req, res) => ok(res, await listCustomFields(db, req.query)));
  router.get('/:id', async (req, res) => ok(res, await readCustomField(db, z.uuid().parse(req.params.id))));
  router.post('/', admin, async (req, res) => ok(res, await createCustomField(db, req.body, actorFrom(res))));
  router.patch('/:id', admin, async (req, res) =>
    ok(res, await updateCustomField(db, z.uuid().parse(req.params.id), req.body, actorFrom(res))),
  );
  // 回填失败可重试；正在回填时 409，避免重建索引与扫描互相覆盖。
  router.post('/:id/backfill', admin, async (req, res) => {
    z.strictObject({}).parse(req.body ?? {});
    const job = await retryCustomFieldBackfill(db, z.uuid().parse(req.params.id), actorFrom(res));
    kickCustomFieldBackfill(db);
    ok(res, job);
  });
  return router;
}
