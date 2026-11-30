import { Router } from 'express';
import { z } from 'zod';
import type { Database } from '../../db/mysql.ts';
import { actorFrom, ok } from '../../middleware/http.ts';
import { exportCustomFields } from './export.ts';
import { createCustomField, listCustomFields, readCustomField, updateCustomField } from './service.ts';

/**
 * 自定义字段定义（P2-3）：列表/筛选/新增/编辑/启停。没有物理删除路由。
 * 定义是全局一套，不按货主拆分；本路由不写任何对象表、字段值或 custom_field_index。
 */
export function customFieldRouter(db: Database): Router {
  const router = Router();
  // 导出必须先于 /:id 注册，否则 export 会被当成 UUID 校验而 422。
  router.get('/export', async (req, res) => {
    const file = await exportCustomFields(db, req.query);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(file.fileName)}`);
    res.send(file.body);
  });
  router.get('/', async (req, res) => ok(res, await listCustomFields(db, req.query)));
  router.get('/:id', async (req, res) => ok(res, await readCustomField(db, z.uuid().parse(req.params.id))));
  router.post('/', async (req, res) => ok(res, await createCustomField(db, req.body, actorFrom(res))));
  router.patch('/:id', async (req, res) =>
    ok(res, await updateCustomField(db, z.uuid().parse(req.params.id), req.body, actorFrom(res))),
  );
  return router;
}
