import { Router } from 'express';
import { z } from 'zod';
import type { Database } from '../../db/mysql.ts';
import { actorFrom, ok } from '../../middleware/http.ts';
import { createCustomField, listCustomFields, readCustomField, updateCustomField } from './service.ts';

/**
 * 自定义字段定义（P2-3）：列表/筛选/新增/编辑/启停。没有物理删除路由。
 * 定义是全局一套，不按货主拆分；本路由不写任何对象表、字段值或 custom_field_index。
 */
export function customFieldRouter(db: Database): Router {
  const router = Router();
  router.get('/', async (req, res) => ok(res, await listCustomFields(db, req.query)));
  router.get('/:id', async (req, res) => ok(res, await readCustomField(db, z.uuid().parse(req.params.id))));
  router.post('/', async (req, res) => ok(res, await createCustomField(db, req.body, actorFrom(res))));
  router.patch('/:id', async (req, res) =>
    ok(res, await updateCustomField(db, z.uuid().parse(req.params.id), req.body, actorFrom(res))),
  );
  return router;
}
