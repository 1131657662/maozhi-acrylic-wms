import { randomUUID } from 'node:crypto';
import {
  catalogCopyResultSchema,
  type CatalogCopyInput,
  catalogLegacyOverviewSchema,
} from '@wms/contracts';
import type { Database } from '../../db/mysql.ts';
import { audit, type Actor } from '../../shared/audit.ts';
import { AppError, ensure } from '../../shared/errors.ts';
import { replayCommand, saveCommand } from '../../shared/idempotency.ts';
import { p53CatalogReady } from '../../db/schema-support.ts';
import { persistedCatalogCopyResultSchema } from './read.ts';
import {
  assertOwnerCatalogReady,
  getVersion,
  head,
  insertEntries,
  nextOwnerVersionNo,
  ownerHead,
  readEntries,
} from './repository.ts';
import { catalogDiff, diffCounts } from './diff.ts';
import { history } from './repository.ts';
import { effectiveOwnerCapability, loadOwnerPreferences } from '../owner-capability/service.ts';

export async function legacyOverview(db: Database) {
  await assertOwnerCatalogReady(db);
  const current = await head(db);
  const version = current ? await getVersion(db, current.versionId) : null;
  const count = await db.get('SELECT COUNT(*) AS n FROM catalog_versions WHERE is_legacy=1');
  return catalogLegacyOverviewSchema.parse({
    current: version,
    revision: current?.revision ?? 0,
    versionCount: Number(count?.n ?? 0),
    entryCount: version?.entryCount ?? 0,
  });
}

export function legacyVersions(db: Database, page: number) {
  return assertOwnerCatalogReady(db).then(() => history(db, page));
}

/** 旧全局目录只读版本校验：旧库/非 legacy 版本明确失败，不误报缺列或可写。 */
export async function readLegacyVersion(db: Database, versionId: number) {
  await assertOwnerCatalogReady(db);
  const version = await getVersion(db, versionId);
  ensure(version.isLegacy, 'CATALOG_LEGACY_IMMUTABLE', '该版本不是旧全局目录，请从货主目录查看');
  return version;
}

export interface CopyLegacyCommand {
  sourceVersionId: number;
  input: CatalogCopyInput;
  key: string;
  actor: Actor;
}
/**
 * 旧全局目录“复制为货主候选”：逐条复制、不重新解析、不换算单位、不改条码/重量；
 * 原版本与扫描事实不变，复制出的候选仍需正常发布（`P5_3_DESIGN` §5.6）。
 */
export async function copyLegacyVersion(db: Database, command: CopyLegacyCommand) {
  if (!(await p53CatalogReady(db)))
    throw new AppError('SCHEMA_NOT_MIGRATED', '条码目录还未完成升级，请联系系统维护人员处理后再试', 409);
  const owner = await loadOwnerPreferences(db, command.input.ownerCode);
  if (!owner) throw new AppError('OWNER_NOT_FOUND', '货主不存在', 404);
  if (!owner.active) throw new AppError('OWNER_INACTIVE', '货主已停用，不能复制目录', 422);
  const effective = await effectiveOwnerCapability(db, command.input.ownerCode);
  if (!effective.catalog.enabled)
    throw new AppError('OWNER_CATALOG_DISABLED', '该货主已关闭条码目录', 422);
  const note = command.input.note ?? null;
  return db.transaction(async (tx) => {
    await tx.get("SELECT value FROM app_meta WHERE meta_key='identity' FOR UPDATE");
    const source = await getVersion(tx, command.sourceVersionId);
    ensure(source.isLegacy, 'CATALOG_LEGACY_IMMUTABLE', '只有旧全局目录版本可以复制为货主候选');
    ensure(source.status !== 'abandoned', 'CATALOG_NOT_PUBLISHABLE', '已放弃的旧版不能复制');
    const input = {
      sourceVersionId: command.sourceVersionId,
      ownerCode: command.input.ownerCode,
      note,
    };
    // 旧幂等结果兼容（T8 F-01）：归一旧格式版本时间后再校验；新结果仍由 catalogCopyResultSchema 写入。
    const old = await replayCommand(
      tx,
      'catalog.copy_legacy',
      command.key,
      input,
      command.actor,
      persistedCatalogCopyResultSchema,
    );
    if (old) return old;
    await tx.get('SELECT code FROM master_owners WHERE code=? FOR UPDATE', [command.input.ownerCode]);
    const base = await ownerHead(tx, command.input.ownerCode);
    const entries = (await readEntries(tx, command.sourceVersionId)).map((entry) => ({
      ...entry,
      productId: null,
      sourceProductCode: null,
    }));
    const counts = diffCounts(catalogDiff(base ? await readEntries(tx, base.versionId) : [], entries));
    const ownerVersionNo = await nextOwnerVersionNo(tx, command.input.ownerCode);
    const sourceRow = await tx.get('SELECT source_bytes,source_name,source_encoding,parser_version FROM catalog_versions WHERE version_id=?', [
      command.sourceVersionId,
    ]);
    await tx.run(
      `INSERT INTO catalog_versions(upload_uuid,owner_code,owner_version_no,is_legacy,capability_version_id,
      base_version_id,base_revision,status,source_kind,source_name,source_encoding,
      source_sha256,content_sha256,parser_version,source_bytes,entry_count,spec_count,diff_json,actor,created_at,published_at)
      VALUES(?,?,?,0,?,?,?,'validated','legacy-copy',?,?,?,?,?,?,?,?,?,?,UTC_TIMESTAMP(3),NULL)`,
      [
        randomUUID(),
        command.input.ownerCode,
        ownerVersionNo,
        effective.versionId,
        base?.versionId ?? null,
        base?.revision ?? 0,
        String(sourceRow!.source_name),
        String(sourceRow!.source_encoding),
        source.sourceSha256,
        source.contentSha256,
        String(sourceRow!.parser_version),
        sourceRow!.source_bytes as Buffer,
        entries.length,
        new Set(entries.map((entry) => entry.sourceSpec)).size,
        JSON.stringify(counts),
        command.actor.username,
      ],
    );
    const inserted = await tx.get('SELECT version_id FROM catalog_versions WHERE owner_code=? AND owner_version_no=?', [
      command.input.ownerCode,
      ownerVersionNo,
    ]);
    const versionId = Number(inserted!.version_id);
    await insertEntries(tx, versionId, entries);
    const version = await getVersion(tx, versionId);
    const result = catalogCopyResultSchema.parse({
      sourceVersionId: command.sourceVersionId,
      entryCount: entries.length,
      contentSha256: source.contentSha256,
      version,
    });
    await audit(tx, command.actor, {
      action: 'catalog.copy_legacy',
      targetId: String(command.sourceVersionId),
      before: { sourceVersionId: command.sourceVersionId, entryCount: source.entryCount },
      after: {
        ownerCode: command.input.ownerCode,
        newVersionId: versionId,
        ownerVersionNo,
        entryCount: entries.length,
        contentSha256: source.contentSha256,
        note,
      },
    });
    await saveCommand(tx, 'catalog.copy_legacy', command.key, input, command.actor, result);
    return result;
  });
}
