import type { Database } from '../../db/mysql.ts';
import { ensure, AppError } from '../../shared/errors.ts';
import { catalogUploadResultSchema } from '@wms/contracts';
import { assertOwnerCatalogReady, getVersion, head, entryRow, ownerHead } from './repository.ts';
import { publicationGate } from './gate.ts';
import { queryVersionDiff } from './diff-query.ts';
import { catalogDiffQuerySchema } from '@wms/contracts';
import { projectUploadResult } from './upload-projection.ts';
import { effectiveOwnerCapability, loadOwnerPreferences } from '../owner-capability/service.ts';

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
  if (!row) throw new AppError('NOT_FOUND', '未找到上传结果，请使用原文件与原幂等键重试', 404);
  const result = catalogUploadResultSchema.parse(JSON.parse(String(row.result_json)));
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
/** 设备清单仍读旧全局目录（旧设备/回放兼容）；owner 目录按货主同步留 P4-2。 */
export async function manifest(db: Database) {
  const current = await head(db);
  ensure(current, 'CATALOG_MIGRATION_NOT_READY', '目录尚未初始化');
  const version = await getVersion(db, current.versionId);
  return {
    versionId: version.versionId,
    entryCount: version.entryCount,
    contentSha256: version.contentSha256,
    hashVersion: 'json-entries-v1',
  };
}
export async function versionEntries(db: Database, input: { versionId: number; after: string; limit: number }) {
  const version = await getVersion(db, input.versionId);
  ensure(version.status === 'published', 'CATALOG_VERSION_UNAVAILABLE', '此目录版本尚未发布');
  const rows = await db.all('SELECT * FROM catalog_entries WHERE version_id=? AND barcode>? ORDER BY barcode LIMIT ?', [
    input.versionId,
    input.after,
    input.limit + 1,
  ]);
  const items = rows
    .slice(0, input.limit)
    .map(entryRow)
    .map((e) => ({
      barcode: e.barcode,
      sourceSpec: e.sourceSpec,
      weightGrams: e.weightGrams,
      catalogVersion: input.versionId,
    }));
  return {
    items,
    nextBarcode: rows.length > input.limit ? items.at(-1)!.barcode : null,
    versionId: input.versionId,
    contentSha256: version.contentSha256,
    entryCount: version.entryCount,
    ownerCode: version.ownerCode,
    ownerVersionNo: version.ownerVersionNo,
    isLegacy: version.isLegacy,
  };
}
