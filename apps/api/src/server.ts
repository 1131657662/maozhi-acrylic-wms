import { developmentConfig } from './db/config.ts';
import { openDatabase } from './db/mysql.ts';
import { createApp } from './app.ts';
import { logger } from './shared/logger.ts';
import { assertCatalogReady } from './db/catalog-readiness.ts';

import { assertHandoffReady } from './db/handoff-readiness.ts';
import { assertLifecycleReady } from './db/lifecycle-readiness.ts';
import { assertStocktakeReady } from './db/stocktake-readiness.ts';
import { assertStocktakeBlindReady } from './db/stocktake-blind-migration.ts';
import { assertStocktakeDiscoveryReady } from './db/stocktake-discovery-migration.ts';
import { assertBoundaryReady } from './db/boundary-readiness.ts';
import { assertCorrectionsReady } from './db/correction-migration.ts';
import { assertMasterReady } from './db/master-readiness.ts';
import { assertAuditReady } from './db/audit-readiness.ts';
import { MaintenanceService } from './features/maintenance/service.ts';
import { localMaintenanceOptions } from './features/maintenance/options.ts';
import { BackupFiles } from './features/maintenance/files.ts';
import { MaintenanceScheduler } from './features/maintenance/scheduler.ts';
import { scheduleEnabled } from './features/maintenance/schedule-plan.ts';
import { scanMessages } from './features/notifications/scan.ts';
import {
  kickCustomFieldBackfill,
  recoverInterruptedCustomFieldBackfills,
} from './features/custom-fields/backfill.ts';

const db = openDatabase(developmentConfig());
const meta = await db.get("SELECT value FROM app_meta WHERE meta_key='identity'");
if (meta?.value !== 'maozhi-local-mysql8-v1') {
  await db.close();
  throw new Error('开发库身份不匹配，请执行 npm run db:setup');
}
const version = await db.get('SELECT VERSION() AS version');
if (!String(version?.version).startsWith('8.')) {
  await db.close();
  throw new Error('开发库必须是MySQL 8');
}
try {
  await assertCatalogReady(db);
  if (
    (await db.get("SELECT state FROM schema_migrations WHERE id='023_catalog_candidate_abandons'"))?.state !== 'applied'
  )
    throw new Error('023 候选放弃迁移未完成，拒绝启动写服务');
  await assertHandoffReady(db);
  await assertLifecycleReady(db);
  await assertStocktakeReady(db);
  await assertStocktakeBlindReady(db);
  await assertStocktakeDiscoveryReady(db);
  await assertBoundaryReady(db);
  await assertCorrectionsReady(db);
  await assertMasterReady(db);
  await assertAuditReady(db);
  if ((await db.get("SELECT state FROM schema_migrations WHERE id='029_notifications'"))?.state !== 'applied')
    throw new Error('029 消息迁移未完成，拒绝启动写服务；请先备份并完成本地迁移');
  if ((await db.get("SELECT state FROM schema_migrations WHERE id='026_maintenance'"))?.state !== 'applied')
    throw new Error('026 维护迁移未完成，拒绝启动写服务；请先备份并完成本地迁移');
  if ((await db.get("SELECT state FROM schema_migrations WHERE id='027_restore_baselines'"))?.state !== 'applied')
    throw new Error('027 恢复迁移未完成，拒绝启动写服务；请先备份并完成本地迁移');
  if (
    (await db.get("SELECT state FROM schema_migrations WHERE id='021_document_date_corrections'"))?.state !== 'applied'
  )
    throw new Error('021 日期更正迁移未完成，拒绝启动写服务');
  if ((await db.get("SELECT state FROM schema_migrations WHERE id='016_outbound_shipments'"))?.state !== 'applied')
    throw new Error('016 发货记录迁移未完成，拒绝启动写服务');
} catch (error) {
  await db.close();
  throw error;
}
const maintenance = new MaintenanceService(db, localMaintenanceOptions(developmentConfig()));
await new BackupFiles(maintenance.options!.directory).prepare();
await maintenance.recover();
const scheduler = new MaintenanceScheduler(
  maintenance,
  () => new Date(),
  (now) => scanMessages(db, now),
);
if (scheduleEnabled(process.env)) scheduler.start();
// 自定义字段索引回填（P2-5）：重启后把中断的「回填中」任务放回队列并推进。
// 038 未应用的库保持原样（不隐式迁移、不创建派生表），索引功能在迁移后才可用。
if ((await db.get("SELECT state FROM schema_migrations WHERE id='038_custom_field_index'"))?.state === 'applied') {
  await recoverInterruptedCustomFieldBackfills(db);
  kickCustomFieldBackfill(db);
}
const server = createApp(db, undefined, undefined, maintenance).listen(4311, '127.0.0.1', () =>
  logger.info('MySQL 开发 API: http://127.0.0.1:4311'),
);
function shutdown(): void {
  server.close(() => {
    void scheduler
      .stop()
      .then(() => maintenance.settled())
      .then(() => db.close())
      .finally(() => process.exit(0));
  });
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
