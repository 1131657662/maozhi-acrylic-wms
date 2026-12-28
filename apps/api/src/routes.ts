import { Router, type RequestHandler } from 'express';
import type { Database } from './db/mysql.ts';
import { outboundController } from './features/outbound/controller.ts';
import { scanController } from './features/scan/controller.ts';
import { inboundController } from './features/inbound/controller.ts';
import { masterRouter } from './features/master-data/router.ts';
import { stockDisplayPlanRouter } from './features/master-data/display-plan-router.ts';
import { outboundPlanController } from './features/outbound/plan-controller.ts';
import { stockRows, auditRows } from './features/outbound/read-models.ts';
import { ok, requireAuth, requireChannel, requireRole, requireWebOrMiniapp } from './middleware/http.ts';
import { journalQuerySchema } from '@wms/contracts';
import { numberingController } from './features/document-numbering/controller.ts';
import { journalRows } from './features/stock/journal.ts';
import { stockSourceController } from './features/stock/source-controller.ts';
import { stockAdjustmentController } from './features/stock/adjust-controller.ts';
import { bucketAdjustmentController } from './features/stock/bucket-adjust-controller.ts';
import { stockMovementRouter } from './features/stock/movement-router.ts';
import { stockAsOfRouter } from './features/stock/as-of-router.ts';
import { stockBucketRouter } from './features/stock/bucket-router.ts';
import { bucketSwitchRouter } from './features/stock/bucket-switch/router.ts';
import { accountingPeriodRouter } from './features/accounting-periods/router.ts';
import { catalogRouter } from './features/catalog/router.ts';
import { handoffRouter } from './features/handoff/router.ts';
import { webListRouter } from './features/web-lists/router.ts';
import { webExportRouter } from './features/web-exports/router.ts';
import { lifecycleRouter } from './features/document-lifecycle/router.ts';
import { correctionRouter } from './features/corrections/router.ts';
import { stocktakeRouter } from './features/stocktake/router.ts';
import { cycleCountRouter } from './features/cycle-count/router.ts';
import { exceptionPackageRouter } from './features/exception-packages/router.ts';
import { roughLocationRouter } from './features/stock/rough-location/router.ts';
import { reportRouter } from './features/reports/router.ts';
import { listPreferencesRouter } from './features/list-preferences/router.ts';
import { auditRouter, auditOk } from './features/audit/router.ts';
import { scanWorkbenchRouter } from './features/scan-workbench/router.ts';
import { workListRouter } from './features/work-list/router.ts';
import { shipmentRouter } from './features/shipments/router.ts';
import { tripRouter } from './features/trips/router.ts';
import { outboundChangeRouter } from './features/outbound/change-router.ts';
import { dateCorrectionRouter } from './features/date-corrections/router.ts';
import { dashboardRouter } from './features/workbench/router.ts';
import { analysisRouter } from './features/analysis/router.ts';
import { statementRouter } from './features/statements/router.ts';
import { printRouter } from './features/print/router.ts';
import type { PrintRuntime } from './features/print/runtime.ts';
import { billingRouter } from './features/billing/router.ts';

export function businessRouter(
  db: Database,
  origins: string[],
  catalogPublishEnabled = false,
  printRuntime?: PrintRuntime,
  bucketCommandBody?: RequestHandler,
): Router {
  const router = Router();
  const outbound = outboundController(db);
  const outboundPlans = outboundPlanController(db);
  const inbound = inboundController(db);
  const scan = scanController(db);
  const numbering = numberingController(db);
  const stockSource = stockSourceController(db);
  // 基础多用户（041）：写操作的角色守卫由各路由按 MULTI_USER_SPEC §2 矩阵挂载；
  // 仓管员保留建单/扫码/清点/确认入库发货/盘点，纠正与配置类动作限管理员。
  const admin = requireRole('admin');
  router.use(requireAuth(db));
  // R1-ER-02：bucketCommand 的大体积 JSON 在认证（及渠道/管理员/同源）校验通过后才解析，并受并发闸门保护。
  if (bucketCommandBody) router.use(bucketCommandBody);
  router.use(dashboardRouter(db, origins));
  router.use(analysisRouter(db, origins));
  router.use(stockMovementRouter(db, origins));
  router.use(stockAsOfRouter(db, origins));
  // P19：通用库存显示方案（GET 登录可读 / PUT 仅管理员）；不新增页面/权限点。
  router.use(stockDisplayPlanRouter(db, origins));
  router.use(stockBucketRouter(db, origins));
  router.use(roughLocationRouter(db, origins));
  router.use(cycleCountRouter(db, origins));
  router.use(exceptionPackageRouter(db, origins));
  router.use(bucketSwitchRouter(db, origins));
  router.use(accountingPeriodRouter(db, origins));
  router.use(statementRouter(db, origins));
  router.use(printRouter(db, origins, printRuntime));
  router.use('/billing', billingRouter(db, origins));
  router.use(dateCorrectionRouter(db, origins));
  router.use(outboundChangeRouter(db, origins));
  router.use(tripRouter(db, origins));
  router.use(shipmentRouter(db, origins));
  router.use(scanWorkbenchRouter(db, origins));
  router.use(workListRouter(db, origins));
  router.use('/web/lists/audit', auditRouter(db, origins));
  router.get('/audit', requireChannel('web', origins), async (_req, res) => auditOk(res, await auditRows(db)));
  router.use('/audit', auditRouter(db, origins));
  router.use(listPreferencesRouter(db, origins));
  router.use(['/master', '/master-data'], masterRouter(db, origins));
  router.use(reportRouter(db, origins));
  router.use(stocktakeRouter(db, origins));
  router.use(lifecycleRouter(db, origins));
  router.use(correctionRouter(db, origins));
  router.use(webListRouter(db, origins));
  router.use(webExportRouter(db, origins));
  router.use(catalogRouter(db, origins, catalogPublishEnabled));
  router.use(handoffRouter(db, origins));
  router.get('/stock/by-source', requireChannel('web', origins), stockSource.stock);
  router.post('/stock/adjustments', requireChannel('web', origins), admin, stockAdjustmentController(db));
  router.post('/stock/bucket-adjustments', requireChannel('web', origins), admin, bucketAdjustmentController(db));
  router.get('/stock/by-source/journal', requireChannel('web', origins), stockSource.journal);
  router.get('/document-numbering', requireChannel('web', origins), numbering.list);
  router.put('/document-numbering/:kind', requireChannel('web', origins), admin, numbering.update);
  router.get('/stock/journal', requireChannel('web', origins), async (req, res) =>
    ok(res, await journalRows(db, journalQuerySchema.parse(req.query).limit)),
  );
  router.get('/outbound', outbound.list);
  router.get('/outbound/:id', outbound.detail);
  router.get('/outbound/:id/scan-records.xlsx', requireChannel('web', origins), outbound.scanExport);
  router.get('/outbound/:id/prefill', requireChannel('web', origins), outbound.prefill);
  router.post('/outbound', requireChannel('web', origins), outboundPlans.create);
  router.patch('/outbound/:id', requireChannel('web', origins), outboundPlans.edit);
  router.post('/outbound/:id/scan-reopen', requireChannel('web', origins), scan.reopen);
  // P13-WX：入库只读 GET 对 miniapp 开放；pda 仍 403，创建/确认等写入口保持 web-only + 同源。
  router.get('/inbound', requireWebOrMiniapp(origins), inbound.list);
  router.get('/inbound/:id', requireWebOrMiniapp(origins), inbound.detail);
  router.post('/inbound', requireChannel('web', origins), inbound.create);
  router.post('/inbound/:id/confirm', requireChannel('web', origins), inbound.confirm);
  router.get('/scan/plans', outbound.list);
  router.get('/scan/plans/:id', outbound.detail);
  router.get('/scan/catalog', scan.catalog);
  router.post('/scan/plans/:id/facts', requireChannel('pda', origins), scan.fact);
  router.post('/scan/plans/:id/submit', requireChannel('pda', origins), scan.freeze);
  router.get('/stock', async (_req, res) => ok(res, await stockRows(db)));
  return router;
}
