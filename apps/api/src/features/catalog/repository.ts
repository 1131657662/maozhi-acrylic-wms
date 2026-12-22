import { catalogVersionSchema, type CatalogVersion } from '@wms/contracts';
import type { Database, Row } from '../../db/mysql.ts';
import { decimalToGrams, gramsToDecimal } from '../../db/weight.ts';
import { AppError } from '../../shared/errors.ts';
import type { CatalogEntry } from './hash.ts';
import { isoDate } from '../../db/dates.ts';
import { p24CatalogReady, p53CatalogReady } from '../../db/schema-support.ts';
import { businessProductCode } from './p24/products.ts';

/** 056 才有的 owner 目录/legacy 新接口：旧库 fail closed 409，不落到缺列 SQL 500。 */
export async function assertOwnerCatalogReady(db: Database): Promise<void> {
  if (!(await p53CatalogReady(db)))
    throw new AppError('SCHEMA_NOT_MIGRATED', '条码目录还未完成升级，请联系系统维护人员处理后再试', 409);
}

const baseVersionFields = `v.version_id AS versionId,v.upload_uuid AS uploadId,
  CASE WHEN a.version_id IS NOT NULL THEN 'abandoned' ELSE v.status END AS status,
  v.base_version_id AS baseVersionId,v.base_revision AS baseRevision,
  v.content_sha256 AS contentSha256,v.source_sha256 AS sourceSha256,v.entry_count AS entryCount,v.spec_count AS specCount,
  v.source_name AS sourceName,v.source_kind AS sourceKind,v.created_at AS createdAt,v.published_at AS publishedAt,v.diff_json,
  a.reason AS abandonReason,a.actor AS abandonActor,a.created_at AS abandonedAt`;
const ownerVersionFields = `,v.owner_code AS ownerCode,v.owner_version_no AS ownerVersionNo,
  v.is_legacy AS isLegacyRaw,v.capability_version_id AS capabilityVersionId`;
const p24VersionFields = `,v.rule_id AS ruleId,v.rule_version AS ruleVersion,v.import_scope AS importScope,
  v.candidate_revision AS candidateRevision,v.source_snapshot_sha256 AS sourceSnapshotSha256,
  v.merged_base_version_id AS mergedBaseVersionId,v.publish_kind AS publishKind,
  v.correction_of_version_id AS correctionOfVersionId,v.correction_reason AS correctionReason,
  v.submitted_by AS submittedBy,v.submitted_at AS submittedAt,v.workflow_stage AS workflowStage,
  v.content_schema_version AS contentSchemaVersion,
  (SELECT COUNT(*) FROM catalog_entries me WHERE me.version_id=v.version_id AND me.product_id IS NOT NULL) AS mappedCount,
  (SELECT COUNT(*) FROM catalog_entries me WHERE me.version_id=v.version_id AND me.product_id IS NULL) AS unmappedCount`;
const versionSource = 'catalog_versions v LEFT JOIN catalog_candidate_abandons a ON a.version_id=v.version_id';

async function versionFields(db: Database): Promise<string> {
  const owner = (await p53CatalogReady(db)) ? ownerVersionFields : '';
  const p24 = (await p24CatalogReady(db)) ? p24VersionFields : '';
  return baseVersionFields + owner + p24;
}
export function versionRow(row: Row): CatalogVersion {
  return catalogVersionSchema.parse({
    ...row,
    // P23-14：版本上传/发布时间统一 ISO（UTC）；原样时间文本在本项目 listTime 下会少 8 小时。
    createdAt: isoDate(row.createdAt),
    publishedAt: row.publishedAt === null || row.publishedAt === undefined ? null : isoDate(row.publishedAt),
    isLegacy: row.isLegacyRaw === undefined || row.isLegacyRaw === null ? false : Number(row.isLegacyRaw) === 1,
    diffCounts: JSON.parse(String(row.diff_json)),
    abandonment:
      row.abandonedAt == null
        ? null
        : {
            reason: row.abandonReason,
            actor: row.abandonActor,
            createdAt: isoDate(row.abandonedAt),
          },
    ruleId: row.ruleId ?? null,
    ruleVersion: row.ruleVersion == null ? null : Number(row.ruleVersion),
    importScope: row.importScope ?? null,
    candidateRevision: row.candidateRevision == null ? 0 : Number(row.candidateRevision),
    sourceSnapshotSha256: row.sourceSnapshotSha256 ?? null,
    mergedBaseVersionId: row.mergedBaseVersionId == null ? null : Number(row.mergedBaseVersionId),
    publishKind: row.publishKind ?? null,
    correctionOfVersionId: row.correctionOfVersionId == null ? null : Number(row.correctionOfVersionId),
    correctionReason: row.correctionReason ?? null,
    submittedBy: row.submittedBy ?? null,
    submittedAt: row.submittedAt == null ? null : isoDate(row.submittedAt),
    workflowStage: row.workflowStage ?? null,
    contentSchemaVersion: row.contentSchemaVersion ?? null,
    mappedCount: row.mappedCount == null ? null : Number(row.mappedCount),
    unmappedCount: row.unmappedCount == null ? null : Number(row.unmappedCount),
  });
}
export async function getVersion(db: Database, id: number): Promise<CatalogVersion> {
  const row = await db.get(
    `SELECT ${await versionFields(db)} FROM ${versionSource} WHERE v.version_id=? AND v.status<>'staging'`,
    [id],
  );
  if (!row) throw new AppError('CATALOG_VERSION_UNAVAILABLE', '目录版本不存在或尚未校验', 409);
  return versionRow(row);
}
export async function readEntries(db: Database, id: number): Promise<CatalogEntry[]> {
  return (await db.all('SELECT * FROM catalog_entries WHERE version_id=? ORDER BY barcode', [id])).map(entryRow);
}
export function entryRow(row: Row): CatalogEntry {
  const weightGrams =
    row.weight_grams !== undefined && row.weight_grams !== null
      ? Number(row.weight_grams)
      : row.weight_tonnes !== undefined && row.weight_tonnes !== null
        ? decimalToGrams(row.weight_tonnes)
        : null;
  return {
    barcode: String(row.barcode),
    sourceSpec: row.source_spec === null ? null : String(row.source_spec),
    rawWeightKg:
      row.raw_weight_kg === null || row.raw_weight_kg === undefined
        ? String(row.raw_weight_value ?? '')
        : String(row.raw_weight_kg),
    weightGrams,
    legacyProductCode: row.legacy_product_code === null ? null : String(row.legacy_product_code),
    productId: row.product_id === undefined || row.product_id === null ? null : String(row.product_id),
    sourceProductCode:
      row.source_product_code === undefined || row.source_product_code === null
        ? null
        : String(row.source_product_code),
    sourceGroupKey:
      row.source_group_key === undefined || row.source_group_key === null ? null : String(row.source_group_key),
    sourceFields:
      row.source_fields_json === undefined || row.source_fields_json === null
        ? null
        : (typeof row.source_fields_json === 'string'
            ? JSON.parse(row.source_fields_json)
            : row.source_fields_json) as Record<string, string | null>,
    rawWeightValue:
      row.raw_weight_value === undefined || row.raw_weight_value === null ? null : String(row.raw_weight_value),
    weightUnit: row.weight_unit === undefined || row.weight_unit === null ? null : String(row.weight_unit),
    productNameSnapshot:
      row.product_name_snapshot === undefined || row.product_name_snapshot === null
        ? null
        : String(row.product_name_snapshot),
    productModelSnapshot:
      row.product_model_snapshot === undefined || row.product_model_snapshot === null
        ? null
        : String(row.product_model_snapshot),
    productExternalCodeSnapshot:
      row.product_external_code_snapshot === undefined || row.product_external_code_snapshot === null
        ? null
        : String(row.product_external_code_snapshot),
    productCodeSnapshot:
      row.product_code_snapshot === undefined || row.product_code_snapshot === null
        ? null
        : businessProductCode(String(row.product_code_snapshot)),
    mappingSource: row.mapping_source === undefined || row.mapping_source === null ? null : String(row.mapping_source),
    sourceRowNo:
      row.source_row_no === undefined || row.source_row_no === null ? null : Number(row.source_row_no),
  };
}
export async function insertEntries(db: Database, id: number, entries: CatalogEntry[]): Promise<void> {
  const ownerAware = await p53CatalogReady(db);
  const p24 = await p24CatalogReady(db);
  for (let offset = 0; offset < entries.length; offset += 250) {
    const batch = entries.slice(offset, offset + 250);
    if (p24)
      await db.run(
        `INSERT INTO catalog_entries(version_id,barcode,source_spec,product_id,source_product_code,raw_weight_kg,weight_tonnes,legacy_product_code,
          source_group_key,source_fields_json,weight_grams,raw_weight_value,weight_unit,product_name_snapshot,product_model_snapshot,
          product_external_code_snapshot,product_code_snapshot,mapping_source,source_row_no)
        VALUES ${batch.map(() => '(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)').join(',')}`,
        batch.flatMap((e) => [
          ...(() => {
            // 旧兼容写路径（旧上传/旧全局复制/测试种子）不写 P24 列：旧行保持 NULL，迁移 down 守卫不误拦。
            const p24Entry =
              e.sourceGroupKey != null ||
              e.sourceFields != null ||
              e.rawWeightValue != null ||
              e.weightUnit != null ||
              e.sourceRowNo != null ||
              e.productNameSnapshot != null ||
              e.productModelSnapshot != null ||
              e.productExternalCodeSnapshot != null ||
              e.productCodeSnapshot != null ||
              e.mappingSource != null;
            return [
              id,
              e.barcode,
              e.sourceSpec,
              e.productId ?? null,
              e.sourceProductCode ?? null,
              e.rawWeightKg,
              p24Entry
                ? e.weightGrams === null || e.weightGrams === undefined
                  ? null
                  : gramsToDecimal(e.weightGrams)
                : gramsToDecimal(
                    e.weightGrams ??
                      (() => {
                        throw new Error('旧目录条目必须包含重量');
                      })(),
                  ),
              e.legacyProductCode,
              p24Entry ? (e.sourceGroupKey ?? null) : null,
              p24Entry && e.sourceFields ? JSON.stringify(e.sourceFields) : null,
              p24Entry ? e.weightGrams : null,
              p24Entry ? (e.rawWeightValue ?? e.rawWeightKg) : null,
              p24Entry ? (e.weightUnit ?? null) : null,
              p24Entry ? (e.productNameSnapshot ?? null) : null,
              p24Entry ? (e.productModelSnapshot ?? null) : null,
              p24Entry ? (e.productExternalCodeSnapshot ?? null) : null,
              p24Entry ? (e.productCodeSnapshot ?? null) : null,
              p24Entry ? (e.mappingSource ?? null) : null,
              p24Entry ? (e.sourceRowNo ?? null) : null,
            ];
          })(),
        ]),
      );
    else if (ownerAware)
      await db.run(
        `INSERT INTO catalog_entries(version_id,barcode,source_spec,product_id,source_product_code,raw_weight_kg,weight_tonnes,legacy_product_code)
        VALUES ${batch.map(() => '(?,?,?,?,?,?,?,?)').join(',')}`,
        batch.flatMap((e) => [
          id,
          e.barcode,
          e.sourceSpec,
          e.productId ?? null,
          e.sourceProductCode ?? null,
          e.rawWeightKg,
          e.weightGrams === null || e.weightGrams === undefined ? null : gramsToDecimal(e.weightGrams),
          e.legacyProductCode,
        ]),
      );
    else
      await db.run(
        `INSERT INTO catalog_entries(version_id,barcode,source_spec,raw_weight_kg,weight_tonnes,legacy_product_code)
        VALUES ${batch.map(() => '(?,?,?,?,?,?)').join(',')}`,
        batch.flatMap((e) => [
          id,
          e.barcode,
          e.sourceSpec,
          e.rawWeightKg,
          e.weightGrams === null || e.weightGrams === undefined ? null : gramsToDecimal(e.weightGrams),
          e.legacyProductCode,
        ]),
      );
  }
}
/** 旧全局目录当前版（056 后表名 catalog_legacy_head，之前仍是 catalog_head）。 */
export async function head(db: Database): Promise<{ versionId: number; revision: number } | null> {
  const table = (await p53CatalogReady(db)) ? 'catalog_legacy_head' : 'catalog_head';
  const row = await db.get(`SELECT active_version_id,revision FROM ${table} WHERE id=1`);
  return row ? { versionId: Number(row.active_version_id), revision: Number(row.revision) } : null;
}
export async function ownerHead(
  db: Database,
  ownerCode: string,
): Promise<{ versionId: number; revision: number } | null> {
  if (!(await p53CatalogReady(db))) return null;
  const row = await db.get('SELECT active_version_id,revision FROM catalog_owner_heads WHERE owner_code=?', [ownerCode]);
  return row ? { versionId: Number(row.active_version_id), revision: Number(row.revision) } : null;
}
/** 当前生效的无版本空壳（发布前 overview 需要 owner 版本号/修订号）。 */
export async function ownerHeadRow(db: Database, ownerCode: string): Promise<Row | undefined> {
  return db.get('SELECT active_version_id,revision FROM catalog_owner_heads WHERE owner_code=?', [ownerCode]);
}
export async function nextOwnerVersionNo(db: Database, ownerCode: string): Promise<number> {
  const row = await db.get('SELECT MAX(owner_version_no) AS n FROM catalog_versions WHERE owner_code=?', [ownerCode]);
  return Number(row?.n ?? 0) + 1;
}
export async function history(db: Database, page: number) {
  const ownerAware = await p53CatalogReady(db);
  const legacy = ownerAware ? ' AND v.is_legacy=1' : '';
  const total = Number(
    (await db.get(`SELECT COUNT(*) AS n FROM catalog_versions v WHERE v.status<>'staging'${legacy}`))?.n ?? 0,
  );
  const rows = await db.all(
    `SELECT ${await versionFields(db)} FROM ${versionSource} WHERE v.status<>'staging'${legacy}
    ORDER BY v.version_id DESC LIMIT 20 OFFSET ?`,
    [(page - 1) * 20],
  );
  return { items: rows.map(versionRow), total };
}
export async function ownerHistory(db: Database, ownerCode: string, page: number) {
  await assertOwnerCatalogReady(db);
  const total = Number(
    (
      await db.get("SELECT COUNT(*) AS n FROM catalog_versions WHERE owner_code=? AND status<>'staging'", [
        ownerCode,
      ])
    )?.n ?? 0,
  );
  const rows = await db.all(
    `SELECT ${await versionFields(db)} FROM ${versionSource}
    WHERE v.owner_code=? AND v.status<>'staging' ORDER BY v.owner_version_no DESC, v.version_id DESC LIMIT 20 OFFSET ?`,
    [ownerCode, (page - 1) * 20],
  );
  return { items: rows.map(versionRow), total };
}
