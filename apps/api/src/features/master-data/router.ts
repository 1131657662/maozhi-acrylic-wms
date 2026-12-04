import { Router } from 'express';
import { z } from 'zod';
import { partyOwnerSchema } from '@wms/contracts';
import type { Database } from '../../db/mysql.ts';
import { actorFrom, ok, requireChannel, requireRole } from '../../middleware/http.ts';
import { masterDataController } from './controller.ts';
import { listContacts } from './contacts-read.ts';
import { createContact, updateContact, setDefaultContact, deleteContact } from './contacts-write.ts';
import { listVehicles, readVehicle, createVehicle, updateVehicle } from './vehicles.ts';
import { masterImportRouter } from './import/router.ts';
import { batchRouter } from '../batches/router.ts';
import { customFieldRouter } from '../custom-fields/router.ts';
export function masterRouter(db: Database, origins: string[]): Router {
  const router = Router(),
    master = masterDataController(db),
    // 主数据（商品/分类/仓库/客户/货主/车辆/联系人/批次/字段配置）写操作仅管理员（041 角色矩阵）。
    admin = requireRole('admin');
  router.use(requireChannel('web', origins));
  router.get('/contacts', async (req, res) => ok(res, await listContacts(db, partyOwnerSchema.parse(req.query))));
  router.post('/contacts', admin, async (req, res) =>
    ok(res, await createContact(db, req.body, actorFrom(res), z.uuid().optional().parse(req.get('idempotency-key')))),
  );
  router.patch('/contacts/:id', admin, async (req, res) =>
    ok(res, await updateContact(db, z.uuid().parse(req.params.id), req.body, actorFrom(res))),
  );
  router.put('/contacts/:id/default', admin, async (req, res) => {
    z.strictObject({}).parse(req.body ?? {});
    ok(res, await setDefaultContact(db, z.uuid().parse(req.params.id), actorFrom(res)));
  });
  router.delete('/contacts/:id', admin, async (req, res) => {
    await deleteContact(db, z.uuid().parse(req.params.id), actorFrom(res));
    ok(res, null);
  });
  router.get('/vehicles', async (req, res) => ok(res, await listVehicles(db, req.query)));
  router.get('/vehicles/:id', async (req, res) => ok(res, await readVehicle(db, z.uuid().parse(req.params.id))));
  router.post('/vehicles', admin, async (req, res) =>
    ok(res, await createVehicle(db, req.body, actorFrom(res), z.uuid().optional().parse(req.get('idempotency-key')))),
  );
  router.patch('/vehicles/:id', admin, async (req, res) =>
    ok(res, await updateVehicle(db, z.uuid().parse(req.params.id), req.body, actorFrom(res))),
  );
  // 批次主数据（P2-2）挂在基础资料前缀下：/master/batches，必须在 /:catalog 之前注册。
  router.use('/batches', batchRouter(db));
  // 字段定义（P2-3）：/master/custom-fields，同样必须在 /:catalog 之前注册。
  router.use('/custom-fields', customFieldRouter(db));
  // 商品/批次导入（P2-6）：模板 → 预览 → 确认，同样必须在 /:catalog 之前注册。
  router.use('/import', masterImportRouter(db));
  router.get('/:catalog', master.list);
  router.get('/:catalog/:code', master.read);
  router.post('/:catalog', admin, master.create);
  router.patch('/:catalog/:code', admin, master.update);
  return router;
}
