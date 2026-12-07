import { WORKBENCH, catalogDiffCountsSchema, type WorkbenchPeriod } from '@wms/contracts';
import type { Database } from '../../db/mysql.ts';
import { isoDate } from '../../db/dates.ts';
import { p53CatalogReady } from '../../db/schema-support.ts';
import { metric, select } from './metrics.ts';

export async function dashboardCatalog(db: Database, period: WorkbenchPeriod) {
  // 056 起旧全局 current 指针改名为 catalog_legacy_head；旧库仍是 catalog_head。
  // 按迁移状态选表（不 try/catch 吞错），dashboard 只读 legacy 当前版，不读 owner head。
  const table = (await p53CatalogReady(db)) ? 'catalog_legacy_head' : 'catalog_head';
  const row = await db.get(
    `${select} v.version_id,v.entry_count,v.published_at,v.diff_json
    FROM ${table} h JOIN catalog_versions v ON v.version_id=h.active_version_id WHERE h.id=1`,
  );
  if (!row) return null;
  const diff = catalogDiffCountsSchema.parse(
    typeof row.diff_json === 'string' ? JSON.parse(row.diff_json) : row.diff_json,
  );
  const publishedAt = row.published_at ? isoDate(row.published_at) : null;
  const current = { from: publishedAt ?? period.to, to: period.to };
  return {
    version: Number(row.version_id),
    publishedAt,
    expired:
      !!publishedAt && Date.parse(period.to) - Date.parse(publishedAt) >= WORKBENCH.catalogDays * WORKBENCH.dayMs,
    entries: metric(Number(row.entry_count), '条', current),
    added: metric(diff.added, '条', current),
    removed: metric(diff.removed, '条', current),
    weight: metric(diff.weight, '条', current),
  };
}
