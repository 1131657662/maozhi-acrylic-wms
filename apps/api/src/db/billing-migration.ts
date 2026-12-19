import type { Database } from './mysql.ts';
import { BILLING_TEXT } from '@wms/contracts';
import { AppError } from '../shared/errors.ts';

const billingTables = [
  'billing_owner_settings',
  'billing_owner_warehouse_priorities',
  'billing_package_agreements',
  'billing_price_versions',
  'billing_surcharge_items',
  'billing_surcharge_prices',
  'billing_warehouse_month_rules',
  'billing_opening_baselines',
  'billing_opening_baseline_lines',
  'billing_fee_events',
  'billing_fee_event_transfers',
  'billing_container_charges',
  'billing_container_charge_trips',
  'billing_invoices',
  'billing_invoice_lines',
  'billing_invoice_source_links',
  'billing_invoice_snapshots',
  'billing_number_sequences',
] as const;
const cache = new WeakMap<object, { version: number; ready: boolean }>();

export async function billingReady(db: Database): Promise<boolean> {
  const cached = cache.get(db.readCacheClock);
  if (cached && cached.version === db.readCacheClock.version) return cached.ready;
  let ready = true;
  for (const table of billingTables) {
    if (!(await db.get(`SHOW TABLES LIKE '${table}'`))) {
      ready = false;
      break;
    }
  }
  if (ready && !(await db.get("SHOW COLUMNS FROM outbound_trips LIKE 'container_type'"))) ready = false;
  cache.set(db.readCacheClock, { version: db.readCacheClock.version, ready });
  return ready;
}

export async function requireBilling(db: Database): Promise<void> {
  if (!(await billingReady(db))) throw new AppError('SCHEMA_NOT_MIGRATED', BILLING_TEXT.notMigrated, 409);
}

/** 064 down 守卫：任一计费业务表已有数据，或出库趟次已写实际柜型，就拒绝回退。 */
export async function guardBillingDown(connection: Database): Promise<void> {
  for (const table of billingTables) {
    if (await connection.get(`SELECT 1 AS hit FROM \`${table}\` LIMIT 1`))
      throw new Error('拒绝回退：计费设置、基线、事件、费用单、快照或占用已有数据，禁止删除历史数据');
  }
  if (await connection.get('SELECT 1 AS hit FROM outbound_trips WHERE container_type IS NOT NULL LIMIT 1'))
    throw new Error('拒绝回退：出库趟次已填写实际柜型，禁止删除柜型列');
  if (await connection.get("SELECT 1 AS hit FROM print_job_items WHERE item_type='billing_statement' LIMIT 1"))
    throw new Error('拒绝回退：已有计费账单打印任务记录，禁止收窄打印子项类型值域');
}
