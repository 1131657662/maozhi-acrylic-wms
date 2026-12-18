import {
  catalogBarcodeTraceResultSchema,
  catalogLookupResultSchema,
  catalogSearchResultSchema,
  catalogSpecSummaryResultSchema,
  type CatalogSearchQuery,
} from '@wms/contracts';
import type { Database, Row } from '../../db/mysql.ts';
import { p53CatalogReady } from '../../db/schema-support.ts';
import { AppError } from '../../shared/errors.ts';
import { isoDate } from '../../db/dates.ts';
import { assertOwnerCatalogReady, entryRow, head, ownerHead } from './repository.ts';

async function currentVersion(db: Database, ownerCode?: string) {
  if (ownerCode) {
    const ownerAware = await p53CatalogReady(db);
    if (!ownerAware) return null;
    const active = await ownerHead(db, ownerCode);
    return active ? { versionId: active.versionId, status: 'published' as const, revision: active.revision } : null;
  }
  const active = await head(db);
  return active ? { versionId: active.versionId, status: 'published' as const, revision: active.revision } : null;
}

export async function searchCatalog(db: Database, query: CatalogSearchQuery) {
  return db.readSnapshot(async (tx) => {
    if (query.ownerCode) await assertOwnerCatalogReady(tx);
    const version = await currentVersion(tx, query.ownerCode);
    if (!version) return catalogSearchResultSchema.parse({ version, items: [], total: 0, ...query });
    const filter = query.q ? " AND (barcode LIKE ? ESCAPE '!' OR source_spec LIKE ? ESCAPE '!')" : '';
    const pattern = `%${escapeLike(query.q)}%`;
    const params = query.q ? [version.versionId, pattern, pattern] : [version.versionId];
    const where = `version_id=?${filter}`;
    const count = await tx.get(`SELECT COUNT(*) AS total FROM catalog_entries WHERE ${where}`, params);
    const rows = await tx.all(`SELECT * FROM catalog_entries WHERE ${where} ORDER BY barcode LIMIT ? OFFSET ?`, [
      ...params,
      query.pageSize,
      (query.page - 1) * query.pageSize,
    ]);
    return catalogSearchResultSchema.parse({
      version,
      items: rows.map((row) => {
        const entry = entryRow(row);
        return { barcode: entry.barcode, sourceSpec: entry.sourceSpec, weightGrams: entry.weightGrams };
      }),
      total: integerValue(count?.total),
      page: query.page,
      pageSize: query.pageSize,
    });
  });
}

export async function summarizeCatalogSpecs(db: Database, ownerCode?: string) {
  return db.readSnapshot(async (tx) => {
    if (ownerCode) await assertOwnerCatalogReady(tx);
    const version = await currentVersion(tx, ownerCode);
    if (!version) return catalogSpecSummaryResultSchema.parse({ version, items: [] });
    const rows = await tx.all(
      `SELECT source_spec AS sourceSpec,COUNT(*) AS barcodeCount,
      CAST(ROUND(SUM(weight_tonnes)*1000000,0) AS CHAR) AS totalWeightGrams,
      CAST(ROUND(MIN(weight_tonnes)*1000000,0) AS CHAR) AS minWeightGrams,
      CAST(ROUND(MAX(weight_tonnes)*1000000,0) AS CHAR) AS maxWeightGrams,
      CAST(ROUND(AVG(weight_tonnes)*1000000,0) AS CHAR) AS averageWeightGrams
      FROM catalog_entries WHERE version_id=? GROUP BY source_spec ORDER BY source_spec`,
      [version.versionId],
    );
    return catalogSpecSummaryResultSchema.parse({ version, items: rows.map(summaryRow) });
  });
}

export async function traceCatalogBarcode(
  db: Database,
  barcode: string,
  options: { ownerCode?: string; legacyOnly?: boolean } = {},
) {
  return db.readSnapshot(async (tx) => {
    const ownerAware = await p53CatalogReady(tx);
    if (options.ownerCode) await assertOwnerCatalogReady(tx);
    // 省略 ownerCode 仅兼容旧全局目录：只回放 legacy 版本，不跨货主汇总（T5 F9）。
    const legacyOnly = options.legacyOnly || (ownerAware && !options.ownerCode);
    const clauses = ["e.barcode=?", "v.status IN ('validated','published')"];
    const values: (string | number)[] = [barcode];
    if (ownerAware && options.ownerCode) {
      clauses.push('v.owner_code=?');
      values.push(options.ownerCode);
    } else if (ownerAware && legacyOnly) clauses.push('v.is_legacy=1');
    // P23-14（K1）：同一货主内按 ownerVersionNo 升序（legacy/缺失按全局 version_id 兜底）；
    // 旧库（无 owner_version_no 列）沿用 version_id。firstVersionId/lastVersionId 取排序后的首尾。
    const orderBy = ownerAware
      ? 'ORDER BY COALESCE(v.owner_version_no,v.version_id),v.version_id'
      : 'ORDER BY e.version_id';
    const rows = await tx.all(
      `SELECT e.*,CASE WHEN a.version_id IS NOT NULL THEN 'abandoned' ELSE v.status END AS status,
      v.created_at AS createdAt,v.published_at AS publishedAt${ownerAware ? ',v.owner_version_no AS ownerVersionNo' : ',NULL AS ownerVersionNo'}
      FROM catalog_entries e INNER JOIN catalog_versions v ON v.version_id=e.version_id
      LEFT JOIN catalog_candidate_abandons a ON a.version_id=v.version_id
      WHERE ${clauses.join(' AND ')} ${orderBy}`,
      values,
    );
    const versions = rows.map(traceRow);
    return catalogBarcodeTraceResultSchema.parse({
      barcode,
      versions,
      firstVersionId: versions[0]?.versionId ?? null,
      lastVersionId: versions.at(-1)?.versionId ?? null,
    });
  });
}

export async function lookupCatalogBarcode(db: Database, barcode: string, ownerCode?: string) {
  return db.readSnapshot(async (tx) => {
    const ownerAware = await p53CatalogReady(tx);
    if (ownerCode) await assertOwnerCatalogReady(tx);
    const version = await currentVersion(tx, ownerCode);
    if (!version) {
      // 本货主尚无已发布 head 时也要判断他货主同码（SPEC §6.5）。
      if (ownerCode && ownerAware && (await otherOwnerHasBarcode(tx, ownerCode, barcode)))
        throw new AppError('BARCODE_OTHER_OWNER', '该条码属于其他货主目录，不能跨货主使用', 422);
      return catalogLookupResultSchema.parse({ found: false, barcode, version, entry: null, ownerCode: ownerCode ?? null });
    }
    const row = ownerAware
      ? await tx.get(
          `SELECT e.*,p.id AS product_ref,p.name AS product_name,p.external_code AS product_external_code
          FROM catalog_entries e LEFT JOIN master_products p ON p.id=e.product_id
          WHERE e.version_id=? AND e.barcode=?`,
          [version.versionId, barcode],
        )
      : await tx.get('SELECT * FROM catalog_entries WHERE version_id=? AND barcode=?', [version.versionId, barcode]);
    if (!row) {
      if (ownerCode && ownerAware && (await otherOwnerHasBarcode(tx, ownerCode, barcode)))
        throw new AppError('BARCODE_OTHER_OWNER', '该条码属于其他货主目录，不能跨货主使用', 422);
      return catalogLookupResultSchema.parse({
        found: false,
        barcode,
        version,
        entry: null,
        ownerCode: ownerCode ?? null,
      });
    }
    const entry = entryRow(row);
    const mapped = row.product_name !== undefined && row.product_name !== null && row.product_ref !== null;
    return catalogLookupResultSchema.parse({
      found: true,
      barcode,
      version,
      entry: { sourceSpec: entry.sourceSpec, weightGrams: entry.weightGrams },
      ownerCode: ownerCode ?? null,
      attribution: mapped ? 'catalog' : 'unmapped',
      product: mapped
        ? {
            id: String(row.product_ref),
            name: String(row.product_name),
            externalCode: row.product_external_code === null ? null : String(row.product_external_code),
          }
        : null,
    });
  });
}

async function otherOwnerHasBarcode(db: Database, ownerCode: string, barcode: string): Promise<boolean> {
  const row = await db.get(
    `SELECT 1 AS hit FROM catalog_owner_heads h
    JOIN catalog_entries e ON e.version_id=h.active_version_id
    WHERE h.owner_code<>? AND e.barcode=? LIMIT 1`,
    [ownerCode, barcode],
  );
  return Boolean(row);
}

function summaryRow(row: Row) {
  return {
    sourceSpec: row.sourceSpec === null ? null : String(row.sourceSpec),
    barcodeCount: integerValue(row.barcodeCount),
    totalWeightGrams: integerValue(row.totalWeightGrams),
    minWeightGrams: integerValue(row.minWeightGrams),
    maxWeightGrams: integerValue(row.maxWeightGrams),
    averageWeightGrams: integerValue(row.averageWeightGrams),
  };
}

function traceRow(row: Row) {
  const entry = entryRow(row);
  return {
    versionId: Number(row.version_id),
    status: row.status,
    // P23-14（K1）：货主内版本号；旧库无该列/旧全局版本返回 null，不拿全局 version_id 冒充。
    ownerVersionNo:
      row.ownerVersionNo === null || row.ownerVersionNo === undefined ? null : Number(row.ownerVersionNo),
    sourceSpec: entry.sourceSpec,
    weightGrams: entry.weightGrams,
    // P23-14：统一 ISO（UTC）；旧库/历史数据同列同格式，前端用 listTime 展示。
    createdAt: isoDate(row.createdAt),
    publishedAt: row.publishedAt === null || row.publishedAt === undefined ? null : isoDate(row.publishedAt),
  };
}

function integerValue(value: unknown): number {
  const text = String(value ?? '0');
  if (!/^\d+$/.test(text)) throw new Error('目录统计必须为非负整数');
  const result = Number(text);
  if (!Number.isSafeInteger(result)) throw new Error('目录统计超出安全整数范围');
  return result;
}

function escapeLike(value: string): string {
  return value.replace(/[!%_]/g, (character) => `!${character}`);
}
