import { createTestDatabase } from './mysql/test-database.ts';
import { seedDemo } from '../apps/api/src/db/seed-test.ts';
import { createApp } from '../apps/api/src/app.ts';
import { E2E_API_ORIGIN, E2E_API_PORT, E2E_WEB_ORIGIN } from './e2e-endpoints.ts';
import { seedNumberingEvidence } from './e2e-numbering-fixtures.ts';
import { seedSourceEvidence } from './e2e-source-fixtures.ts';
import { seedReportEvidence } from './report-fixtures.ts';
import { mkdirSync, writeFileSync } from 'node:fs';
import { adminConfig } from './mysql/local-config.ts';
import { MaintenanceService } from '../apps/api/src/features/maintenance/service.ts';
import { localMaintenanceOptions } from '../apps/api/src/features/maintenance/options.ts';
import { BackupFiles } from '../apps/api/src/features/maintenance/files.ts';
import { MaintenanceScheduler } from '../apps/api/src/features/maintenance/scheduler.ts';
import { scheduleEnabled } from '../apps/api/src/features/maintenance/schedule-plan.ts';

const { db, name, dispose } = await createTestDatabase();
mkdirSync('.local', { recursive: true });
writeFileSync('.local/e2e-database.json', JSON.stringify({ name }));
await seedDemo(db, 'e2e-only-password');
await seedNumberingEvidence(db);
await seedSourceEvidence(db);
await seedReportEvidence(db);
// This workflow fixture represents an ERP product; the database is disposable, never the sample database.
await db.run(
  "UPDATE master_products SET source_kind='erp-product',origin_kind='legacy',inventory_eligible=1 WHERE code='ACR-032'",
);
const options = localMaintenanceOptions({ ...adminConfig(), database: name });
const maintenance = new MaintenanceService(db, options);
await new BackupFiles(options.directory).prepare();
await maintenance.recover();
const scheduler = new MaintenanceScheduler(maintenance);
if (scheduleEnabled({ ...process.env, NODE_ENV: 'test' })) scheduler.start();
const server = createApp(
  db,
  [E2E_WEB_ORIGIN, E2E_API_ORIGIN],
  undefined,
  maintenance,
).listen(Number(process.env.TEST_PORT ?? E2E_API_PORT), '127.0.0.1');

let closing = false;
async function shutdown(): Promise<void> {
  if (closing) return;
  closing = true;
  await new Promise<void>((resolve) => server.close(() => resolve()));
  await scheduler.stop();
  await maintenance.settled();
  await dispose();
}
process.once('SIGTERM', () => void shutdown());
process.once('SIGINT', () => void shutdown());
