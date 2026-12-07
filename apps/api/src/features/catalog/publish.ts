import { randomUUID } from 'node:crypto';
import { catalogPublishResultSchema, catalogCandidateCopy, type CatalogVersion } from '@wms/contracts';
import type { Database } from '../../db/mysql.ts';
import { audit, type Actor } from '../../shared/audit.ts';
import { ensure, AppError } from '../../shared/errors.ts';
import { replayCommand, saveCommand } from '../../shared/idempotency.ts';
import { getVersion, readEntries } from './repository.ts';
import { contentHash } from './hash.ts';
import { assertPublicationGate } from './gate.ts';
import { p53CatalogReady } from '../../db/schema-support.ts';
import { effectiveOwnerCapability, loadOwnerPreferences } from '../owner-capability/service.ts';

interface PublishCommand {
  versionId: number;
  baseRevision: number;
  contentSha256: string;
  key: string;
  actor: Actor;
  enabled: boolean;
}
export async function publishCatalog(db: Database, command: PublishCommand) {
  if (!(await p53CatalogReady(db)))
    throw new AppError('SCHEMA_NOT_MIGRATED', '条码目录迁移尚未完成，请先完成迁移', 409);
  const input = {
    versionId: command.versionId,
    baseRevision: command.baseRevision,
    contentSha256: command.contentSha256,
  };
  return db.transaction(async (tx) => {
    await tx.get("SELECT value FROM app_meta WHERE meta_key='identity' FOR UPDATE");
    const old = await replayCommand(
      tx,
      'catalog.publish',
      command.key,
      input,
      command.actor,
      catalogPublishResultSchema,
    );
    if (old) return old;
    const version = await getVersion(tx, command.versionId);
    if (version.isLegacy || version.ownerCode === null)
      throw new AppError('CATALOG_LEGACY_IMMUTABLE', '旧全局目录已冻结，不能直接发布；请先复制为货主候选', 422);
    // 同一货主的保存/发布串行化：先锁货主行，再锁所有者当前版指针。
    await tx.get('SELECT code FROM master_owners WHERE code=? FOR UPDATE', [version.ownerCode]);
    const current = await tx.get(
      'SELECT active_version_id,revision FROM catalog_owner_heads WHERE owner_code=? FOR UPDATE',
      [version.ownerCode],
    );
    if (version.status === 'abandoned') throw new AppError('CATALOG_ABANDONED', catalogCandidateCopy.abandoned, 422);
    await assertPublicationGate(tx, command.enabled);
    await assertOwnerPublishable(tx, version.ownerCode);
    const headVersionId = current ? Number(current.active_version_id) : null;
    const headRevision = current ? Number(current.revision) : 0;
    const currentOwnerVersionNo = headVersionId
      ? Number(
          (await tx.get('SELECT owner_version_no FROM catalog_versions WHERE version_id=?', [headVersionId]))
            ?.owner_version_no ?? 0,
        )
      : 0;
    ensure(
      command.baseRevision === headRevision && version.baseRevision === headRevision,
      'CATALOG_BASE_CHANGED',
      catalogCandidateCopy.baseChanged,
    );
    ensure(
      version.baseVersionId === headVersionId,
      'CATALOG_BASE_CHANGED',
      catalogCandidateCopy.baseChanged,
    );
    ensure(
      version.status === 'validated' && (version.ownerVersionNo ?? 0) > currentOwnerVersionNo,
      'CATALOG_NOT_PUBLISHABLE',
      '该版本不能再次发布或倒退发布',
    );
    const entries = await readEntries(tx, version.versionId);
    ensure(
      version.contentSha256 === command.contentSha256 &&
        entries.length === version.entryCount &&
        contentHash(entries) === version.contentSha256,
      'CATALOG_NOT_PUBLISHABLE',
      '候选完整性核验失败，当前目录未变',
    );
    return commitPublication(tx, command, version, headRevision + 1);
  });
}
async function assertOwnerPublishable(db: Database, ownerCode: string): Promise<void> {
  const owner = await loadOwnerPreferences(db, ownerCode);
  if (!owner) throw new AppError('OWNER_NOT_FOUND', '货主不存在', 404);
  if (!owner.active) throw new AppError('OWNER_INACTIVE', '货主已停用，不能发布目录', 422);
  const effective = await effectiveOwnerCapability(db, ownerCode);
  if (!effective.catalog.enabled)
    throw new AppError('OWNER_CATALOG_DISABLED', '该货主已关闭条码目录', 422);
}
async function commitPublication(
  db: Database,
  command: PublishCommand,
  version: CatalogVersion,
  revision: number,
) {
  const operationId = randomUUID();
  await db.run("UPDATE catalog_versions SET status='published',published_at=UTC_TIMESTAMP(3) WHERE version_id=?", [
    version.versionId,
  ]);
  await db.run(
    `INSERT INTO catalog_owner_heads(owner_code,active_version_id,revision,updated_at)
    VALUES(?,?,?,UTC_TIMESTAMP(3))
    ON DUPLICATE KEY UPDATE active_version_id=VALUES(active_version_id),revision=VALUES(revision),updated_at=VALUES(updated_at)`,
    [version.ownerCode, version.versionId, revision],
  );
  const result = {
    activeVersion: version.versionId,
    revision,
    operationId,
    publishedAt: (await getVersion(db, version.versionId)).publishedAt!,
    ownerCode: version.ownerCode,
    ownerVersionNo: version.ownerVersionNo,
  };
  await audit(db, command.actor, {
    action: 'catalog.publish',
    targetId: operationId,
    before: { versionId: version.baseVersionId, ownerCode: version.ownerCode },
    after: { ...result, diffCounts: version.diffCounts, capabilityVersionId: version.capabilityVersionId },
  });
  await saveCommand(
    db,
    'catalog.publish',
    command.key,
    { versionId: command.versionId, baseRevision: command.baseRevision, contentSha256: command.contentSha256 },
    command.actor,
    result,
  );
  return result;
}
