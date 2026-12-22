import { z } from 'zod';
import type { Database } from '../../db/mysql.ts';
import { ensure, AppError } from '../../shared/errors.ts';
import { isoDate } from '../../db/dates.ts';
import { assertOwnerCatalogReady, getVersion, head, entryRow, ownerHead, readEntries } from './repository.ts';
import { publicationGate } from './gate.ts';
import { queryVersionDiff } from './diff-query.ts';
import {
  catalogCopyResultSchema,
  catalogDiffQuerySchema,
  catalogManifestSchema,
  catalogUploadResultSchema,
} from '@wms/contracts';
import { projectUploadResult } from './upload-projection.ts';
import { effectiveOwnerCapability, loadOwnerPreferences } from '../owner-capability/service.ts';
import { p24CatalogReady } from '../../db/schema-support.ts';
import { contentHash } from './hash.ts';
import { businessProductCode } from './p24/products.ts';

/** 库内 DATETIME(3) 文本（UTC，`dateStrings:true` 下的旧持久化格式）。 */
const LEGACY_DB_DATETIME = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}(?:\.\d{1,3})?$/;

/**
 * P23-19 K1b 兼容（T8 F-01）：存量 `idempotent_commands.result_json`（`catalog.upload` / `catalog.copy_legacy`）
 * 里的 `version.createdAt/publishedAt` 在 P23 前是库内 UTC 文本；`catalogVersionSchema` 收紧为
 * `z.iso.datetime()` 后，读取旧结果与旧幂等重放会解析失败。读取/重放前先把旧格式时间归一为 ISO，
 * 不放宽新契约、不改写既有行、不新增迁移。
 */
function normalizePersistedTime(value: unknown): unknown {
  if (value === null || value === undefined) return value;
  return typeof value === 'string' && LEGACY_DB_DATETIME.test(value) ? isoDate(value) : value;
}

export function normalizePersistedCatalogResultVersionTimes(input: unknown): unknown {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) return input;
  const result = input as Record<string, unknown>;
  const version = result.version;
  if (typeof version !== 'object' || version === null || Array.isArray(version)) return input;
  const versionRecord = version as Record<string, unknown>;
  if (!('createdAt' in versionRecord) && !('publishedAt' in versionRecord)) return input;
  return {
    ...result,
    version: {
      ...versionRecord,
      createdAt: normalizePersistedTime(versionRecord.createdAt),
      publishedAt: normalizePersistedTime(versionRecord.publishedAt),
    },
  };
}

/** 读取/重放 `catalog.upload` 旧持久化结果：先归一旧版本时间，再按现行契约校验（输出 ISO）。 */
export const persistedCatalogUploadResultSchema = z.preprocess(
  normalizePersistedCatalogResultVersionTimes,
  catalogUploadResultSchema,
);
/** 读取/重放 `catalog.copy_legacy` 旧持久化结果：同上。 */
export const persistedCatalogCopyResultSchema = z.preprocess(
  normalizePersistedCatalogResultVersionTimes,
  catalogCopyResultSchema,
);

export async function overview(db: Database, enabled: boolean, ownerCode?: string) {
  if (!ownerCode) {
    return db.transaction(async (tx) => {
      const current = await head(tx);
      return {
        current: current ? await getVersion(tx, current.versionId) : null,
        revision: current?.revision ?? 0,
        gate: await publicationGate(tx, enabled),
        ownerCode: null,
        isLegacy: true,
      };
    });
  }
  return db.transaction(async (tx) => {
    await assertOwnerCatalogReady(tx);
    const owner = await loadOwnerPreferences(tx, ownerCode);
    if (!owner) throw new AppError('OWNER_NOT_FOUND', '货主不存在', 404);
    const effective = await effectiveOwnerCapability(tx, ownerCode);
    const current = await ownerHead(tx, ownerCode);
    const version = current ? await getVersion(tx, current.versionId) : null;
    const gate = await publicationGate(tx, enabled);
    if (!owner.active) gate.reasons.push('货主已停用，只能查看历史目录');
    if (!effective.catalog.enabled) gate.reasons.push('该货主已关闭条码目录');
    // P23 A-01：货主停用/目录关闭同样属于发布门禁；push 原因后必须重算 allowed，
    // 否则页面拿到的 gate.allowed 仍为 true（与实际 422 阻断不一致）。错误码/校验保持不变。
    gate.allowed = gate.reasons.length === 0;
    return {
      ownerCode,
      ownerVersionNo: version?.ownerVersionNo ?? null,
      ownerActive: owner.active,
      ownerCatalogEnabled: effective.catalog.enabled,
      current: version,
      revision: current?.revision ?? 0,
      gate,
    };
  });
}
export async function uploadResult(db: Database, id: string, username: string) {
  const row = await db.get('SELECT result_json FROM idempotent_commands WHERE command_key=?', [
    `catalog.upload:${username}:${id}`,
  ]);
  if (!row) throw new AppError('NOT_FOUND', '未找到上传结果，请使用原文件重新上传并重试。', 404);
  // P23-19 K1b 兼容（T8 F-01）：旧 result_json 的版本时间可能是库内 UTC 文本，先归一为 ISO 再按契约校验。
  const result = persistedCatalogUploadResultSchema.parse(JSON.parse(String(row.result_json)));
  return projectUploadResult(db, result);
}
export async function versionDiff(
  db: Database,
  input: { versionId: number; kind: string; after: string; limit: number },
) {
  return queryVersionDiff(db, {
    versionId: input.versionId,
    ...catalogDiffQuerySchema.parse({ kind: input.kind, afterBarcode: input.after, limit: input.limit }),
  });
}
/**
 * 设备目录清单：指定 ownerCode 时返回该货主当前已发布目录（含发布态/版本/映射计数/条目完整性摘要）；
 * 省略 ownerCode 保留旧全局目录只读兼容（不用于新作业）。
 */
export async function manifest(db: Database, ownerCode?: string) {
  const p24 = await p24CatalogReady(db);
  if (ownerCode) {
    if (!p24) throw new AppError('SCHEMA_NOT_MIGRATED', '条码目录还没完成系统升级，请联系维护人员处理后再试。', 409);
    const owner = await loadOwnerPreferences(db, ownerCode);
    if (!owner) throw new AppError('OWNER_NOT_FOUND', '货主不存在', 404);
    const current = await ownerHead(db, ownerCode);
    if (!current) throw new AppError('CATALOG_NOT_PUBLISHED', '该货主尚无已发布目录', 409);
    const version = await getVersion(db, current.versionId);
    ensure(version.status === 'published', 'CATALOG_NOT_PUBLISHED', '该货主尚无已发布目录');
    let entriesSha256 = version.contentSha256;
    if (version.contentSchemaVersion) {
      const entries = await readEntries(db, version.versionId);
      entriesSha256 = contentHash(entries);
    }
    const rule = version.ruleId
      ? await db.get('SELECT source_key_def_sha256 FROM catalog_import_rules WHERE id=?', [version.ruleId])
      : undefined;
    return catalogManifestSchema.parse({
      versionId: version.versionId,
      entryCount: version.entryCount,
      contentSha256: version.contentSha256,
      entriesSha256,
      hashVersion: 'json-entries-v1',
      ownerCode,
      ownerVersionNo: version.ownerVersionNo,
      publishKind: version.publishKind,
      publishedAt: version.publishedAt,
      mappedCount: version.mappedCount ?? 0,
      unmappedCount: version.unmappedCount ?? 0,
      sourceKeyDefSha256: rule?.source_key_def_sha256 == null ? null : String(rule.source_key_def_sha256),
      contentSchemaVersion: version.contentSchemaVersion,
      syncedAt: new Date().toISOString(),
    });
  }
  const current = await head(db);
  ensure(current, 'CATALOG_MIGRATION_NOT_READY', '目录尚未初始化');
  const version = await getVersion(db, current.versionId);
  return catalogManifestSchema.parse({
    versionId: version.versionId,
    entryCount: version.entryCount,
    contentSha256: version.contentSha256,
    entriesSha256: version.contentSha256,
    hashVersion: 'json-entries-v1',
    ownerCode: null,
    ownerVersionNo: null,
    publishKind: null,
    publishedAt: version.publishedAt,
    mappedCount: version.mappedCount ?? 0,
    unmappedCount: version.unmappedCount ?? 0,
    sourceKeyDefSha256: null,
    contentSchemaVersion: null,
    syncedAt: new Date().toISOString(),
  });
}
export async function versionEntries(db: Database, input: { versionId: number; after: string; limit: number }) {
  const version = await getVersion(db, input.versionId);
  ensure(version.status === 'published', 'CATALOG_VERSION_UNAVAILABLE', '此目录版本尚未发布');
  const p24 = await p24CatalogReady(db);
  const rows = p24
    ? await db.all(
        `SELECT e.*,p.active AS product_active,p.source_del_flag AS product_del,p.owner_code AS product_owner,
           p.code AS product_code,p.name AS product_name,p.model AS product_model,p.external_code AS product_external_code
         FROM catalog_entries e LEFT JOIN master_products p ON p.id=e.product_id
         WHERE e.version_id=? AND e.barcode>? ORDER BY e.barcode LIMIT ?`,
        [input.versionId, input.after, input.limit + 1],
      )
    : await db.all('SELECT * FROM catalog_entries WHERE version_id=? AND barcode>? ORDER BY barcode LIMIT ?', [
        input.versionId,
        input.after,
        input.limit + 1,
      ]);
  const items = rows.slice(0, input.limit).map((row) => {
    const e = entryRow(row);
    const base = {
      barcode: e.barcode,
      sourceSpec: e.sourceSpec,
      weightGrams: e.weightGrams,
      catalogVersion: input.versionId,
    };
    if (!p24 || (!version.contentSchemaVersion && !version.ruleId)) return base;
    const hasProduct = row.product_id !== null && row.product_id !== undefined && row.product_name !== null && row.product_name !== undefined;
    const valid =
      hasProduct &&
      Number(row.product_active ?? 1) === 1 &&
      Number(row.product_del ?? 0) === 0 &&
      (version.ownerCode === null || String(row.product_owner) === version.ownerCode);
    return {
      ...base,
      mappingStatus: valid ? 'mapped' : hasProduct ? 'invalid' : 'unmapped',
      productId: e.productId ?? null,
      productCode:
        businessProductCode(e.productCodeSnapshot) ??
        businessProductCode(row.product_code == null ? null : String(row.product_code)),
      productName: e.productNameSnapshot ?? (row.product_name == null ? null : String(row.product_name)),
      productModel: e.productModelSnapshot ?? (row.product_model == null ? null : String(row.product_model)),
      productExternalCode: e.productExternalCodeSnapshot ?? (row.product_external_code == null ? null : String(row.product_external_code)),
      sourceGroupKey: e.sourceGroupKey ?? null,
      sourceFields: e.sourceFields ?? undefined,
      rawWeightValue: e.rawWeightValue ?? null,
      weightUnit: e.weightUnit ?? null,
      sourceRowNo: e.sourceRowNo ?? null,
    };
  });
  return {
    items,
    nextBarcode: rows.length > input.limit ? items.at(-1)!.barcode : null,
    versionId: input.versionId,
    contentSha256: version.contentSha256,
    entryCount: version.entryCount,
    ownerCode: version.ownerCode,
    ownerVersionNo: version.ownerVersionNo,
    isLegacy: version.isLegacy,
    publishKind: version.publishKind,
    mappedCount: version.mappedCount ?? undefined,
    unmappedCount: version.unmappedCount ?? undefined,
  };
}
