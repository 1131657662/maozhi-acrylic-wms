import { Router } from 'express';
import { z } from 'zod';
import { partyOwnerSchema } from '@wms/contracts';
import type { Database } from '../../db/mysql.ts';
import { actorFrom, ok, requireChannel, requireRole } from '../../middleware/http.ts';
import { masterDataController } from './controller.ts';
import { parseCatalog } from './catalogs.ts';
import { listContacts } from './contacts-read.ts';
import { createContact, updateContact, setDefaultContact, deleteContact } from './contacts-write.ts';
import { listVehicles, readVehicle, createVehicle, updateVehicle } from './vehicles.ts';
import { masterImportRouter } from './import/router.ts';
import { batchRouter } from '../batches/router.ts';
import { customFieldRouter } from '../custom-fields/router.ts';
import { ownerCapabilityRouter } from '../owner-capability/router.ts';
import { exportProducts } from './export.ts';
import { masterOptionsRouter } from './options/router.ts';
import { masterSummary, masterReferenceSummary, searchMasterData } from './insights.ts';
import { exportMasterCatalog, parseExportCatalog } from './export-catalog.ts';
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
  router.get('/vehicles/:id', async (req, res, next) => {
    // P11：/vehicles/export 必须落到 /:catalog/export（与 /exports/products 区分），不能交给 UUID 解析。
    if (req.params.id === 'export') return next();
    ok(res, await readVehicle(db, z.uuid().parse(req.params.id)));
  });
  router.post('/vehicles', admin, async (req, res) =>
    ok(res, await createVehicle(db, req.body, actorFrom(res), z.uuid().optional().parse(req.get('idempotency-key')))),
  );
  router.patch('/vehicles/:id', admin, async (req, res) =>
    ok(res, await updateVehicle(db, z.uuid().parse(req.params.id), req.body, actorFrom(res))),
  );
  // 批次主数据（P2-2）挂在基础资料前缀下：/master/batches，必须在 /:catalog 之前注册。
  router.use('/batches', batchRouter(db));
  // P5-3 货主作业设置：/master/owners/:code/capability，必须在 /:catalog 之前注册。
  router.use('/owners/:code/capability', ownerCapabilityRouter(db));
  // 字段定义（P2-3）：/master/custom-fields，同样必须在 /:catalog 之前注册。
  router.use('/custom-fields', customFieldRouter(db));
  // 商品/批次导入（P2-6）：模板 → 预览 → 确认，同样必须在 /:catalog 之前注册。
  router.use('/import', masterImportRouter(db));
  // P11-2 业务字典与存量映射：/master/options，必须在 /:catalog 之前注册。
  router.use('/options', masterOptionsRouter(db));
  // P11-1 只读聚合：页签计数/数据质量与跨资料搜索，必须在 /:catalog 之前注册。
  router.get('/summary', async (_req, res) => ok(res, await masterSummary(db)));
  router.get('/search', async (req, res) => ok(res, await searchMasterData(db, req.query)));
  // P5-3 商品导出（按货主作业设置字段）：/master/exports/products，必须在 /:catalog 之前注册。
  router.get('/exports/products', async (req, res) => {
    const { ownerCode } = z
      .object({ ownerCode: z.string().trim().min(1).max(80).optional() })
      .parse(req.query);
    const result = await exportProducts(db, ownerCode);
    res.set('Cache-Control', 'private, no-store');
    res.attachment(result.fileName);
    res.type('text/csv; charset=utf-8');
    res.send(result.text);
  });
  // P11-1 每页签导出（当前筛选全部命中，CSV 直出）：必须在 /:catalog/:code 之前注册。
  router.get('/:catalog/export', async (req, res) => {
    const result = await exportMasterCatalog(db, parseExportCatalog(req.params.catalog), req.query);
    res.set('Cache-Control', 'private, no-store');
    res.attachment(result.fileName);
    res.type('text/csv; charset=utf-8');
    res.send(result.text);
  });
  // P11-1 停用前引用摘要（只读；服务端停用 422 仍是唯一权威）。
  router.get('/:catalog/:code/references', async (req, res) =>
    ok(res, await masterReferenceSummary(db, parseCatalog(req.params.catalog), String(req.params.code))),
  );
  router.get('/:catalog', master.list);
  router.get('/:catalog/:code', master.read);
  router.post('/:catalog', admin, master.create);
  router.patch('/:catalog/:code', admin, master.update);
  return router;
}
