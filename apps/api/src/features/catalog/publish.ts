import { randomUUID } from 'node:crypto';
import {
  catalogPublishResultSchema,
  catalogCandidateCopy,
  type CatalogPublishKind,
  type CatalogVersion,
} from '@wms/contracts';
import type { Database } from '../../db/mysql.ts';
import { audit, type Actor } from '../../shared/audit.ts';
import { ensure, AppError } from '../../shared/errors.ts';
import { replayCommand, saveCommand } from '../../shared/idempotency.ts';
import { getVersion, readEntries } from './repository.ts';
import { catalogContentHashV2, contentHash } from './hash.ts';
import { assertPublicationGate } from './gate.ts';
import { p24CatalogReady, p53CatalogReady } from '../../db/schema-support.ts';
import { effectiveOwnerCapability, loadOwnerPreferences } from '../owner-capability/service.ts';
import { activeRule, getRule } from './rules.ts';
import { loadGroupStates, mappingCounts } from './p24-candidates.ts';
import { markStaleCandidatesOnHeadChange } from './stale.ts';
import { sourceKeyDefinitionJson } from './p24/source.ts';
import { markCorrectionImpact } from '../scan/review.ts';

interface PublishCommand {
  versionId: number;
  baseRevision: number;
  contentSha256: string;
  publishKind?: CatalogPublishKind;
  expectedRevision?: number;
  key: string;
  actor: Actor;
  enabled: boolean;
}
export async function publishCatalog(db: Database, command: PublishCommand) {
  if (!(await p53CatalogReady(db)))
    throw new AppError('SCHEMA_NOT_MIGRATED', '条码目录还未完成升级，请联系系统维护人员处理后再试', 409);
  const input: Record<string, unknown> = {
    versionId: command.versionId,
    baseRevision: command.baseRevision,
    contentSha256: command.contentSha256,
  };
  if (command.publishKind !== undefined) input.publishKind = command.publishKind;
  if (command.expectedRevision !== undefined) input.expectedRevision = command.expectedRevision;
  return db.transaction(async (tx) => {
    await tx.get("SELECT value FROM app_meta WHERE meta_key='identity' FOR UPDATE");
    const old = await replayCommand(tx, 'catalog.publish', command.key, input, command.actor, catalogPublishResultSchema);
    if (old) return old;
    const version = await getVersion(tx, command.versionId);
    if (version.isLegacy || version.ownerCode === null)
      throw new AppError('CATALOG_LEGACY_IMMUTABLE', '旧全局目录已停止更新，不能直接发布；请先复制为货主候选', 422);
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
    const p24 = (await p24CatalogReady(tx)) && (version.contentSchemaVersion === 'p24-content-v1' || version.ruleId !== null || version.importScope !== null);
    if (!p24) {
      const entries = await readEntries(tx, version.versionId);
      ensure(
        version.contentSha256 === command.contentSha256 &&
          entries.length === version.entryCount &&
          contentHash(entries) === version.contentSha256,
        'CATALOG_NOT_PUBLISHABLE',
        '候选完整性核验失败，当前目录未变',
      );
      return commitLegacyPublication(tx, command, version, headRevision + 1);
    }
    return publishP24(tx, command, version, input, headVersionId, headRevision);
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
async function commitLegacyPublication(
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
  if (version.ownerCode)
    await markStaleCandidatesOnHeadChange(db, version.ownerCode, version.versionId, revision);
  const result = {
    activeVersion: version.versionId,
    revision,
    operationId,
    publishedAt: (await getVersion(db, version.versionId)).publishedAt!,
    ownerCode: version.ownerCode,
    ownerVersionNo: version.ownerVersionNo,
    publishKind: null,
    candidateRevision: null,
    mappedCount: null,
    unmappedCount: null,
    deletedCount: null,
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
  return catalogPublishResultSchema.parse(result);
}

async function publishP24(
  db: Database,
  command: PublishCommand,
  version: CatalogVersion,
  idemInput: Record<string, unknown>,
  headVersionId: number | null,
  headRevision: number,
) {
  const ownerCode = version.ownerCode!;
  if (!command.publishKind)
    throw new AppError('CATALOG_PUBLISH_KIND_INVALID', '请选择发布态（参考资料 / 商品扫码可用）', 422);
  if (command.expectedRevision === undefined)
    throw new AppError('CATALOG_CANDIDATE_REVISION_CONFLICT', '缺少候选修订，请刷新后重新发布', 409);
  if (command.expectedRevision !== version.candidateRevision)
    throw new AppError('CATALOG_CANDIDATE_REVISION_CONFLICT', '候选修订已变化，请刷新后重试', 409, {
      currentRevision: version.candidateRevision,
      expectedRevision: command.expectedRevision,
    });
  const rule = version.ruleId ? await getRule(db, version.ruleId) : null;
  if (!rule) throw new AppError('CATALOG_RULE_INACTIVE', '候选缺少导入规则，不能发布', 409);
  const active = await activeRule(db, ownerCode);
  if (!active || active.ruleId !== rule.ruleId)
    throw new AppError('CATALOG_RULE_INACTIVE', '候选的导入规则已被取代或停用，请管理员确认规则后重建候选', 409);
  if (version.workflowStage === 'stale')
    throw new AppError('CATALOG_CANDIDATE_STALE', '候选已过期，请重建候选并重新核对', 409);
  const unconfirmedWeight = Number(
    (await db.get('SELECT COUNT(*) AS n FROM catalog_entries WHERE version_id=? AND weight_tonnes IS NULL', [version.versionId]))?.n ?? 0,
  );
  if (unconfirmedWeight > 0)
    throw new AppError(
      'CATALOG_WEIGHT_UNIT_UNKNOWN',
      `存在 ${unconfirmedWeight} 条重量单位未确认的条码，不能发布参考重量；请管理员确认单位后重建候选`,
      422,
    );
  const ruleConfig = {
    format: rule.format,
    fileOptions: rule.fileOptions,
    columns: rule.columns,
    weightUnit: rule.weightUnit,
    normalization: rule.normalization,
    sourceKey: rule.sourceKey,
  } as const;
  const entries = await readEntries(db, version.versionId);
  const computed = catalogContentHashV2(entries, {
    ownerCode,
    ruleId: version.ruleId,
    ruleVersion: version.ruleVersion,
    sourceKeyDefSha256: rule.sourceKeyDefSha256,
    contentSchemaVersion: version.contentSchemaVersion ?? 'p24-content-v1',
  });
  ensure(
    version.contentSha256 === command.contentSha256 && computed === version.contentSha256 && entries.length === version.entryCount,
    'CATALOG_NOT_PUBLISHABLE',
    '候选完整性核验失败，当前目录未变',
  );
  const { states } = await loadGroupStates(db, version, ruleConfig);
  const counts = mappingCounts(states);
  const correction = await db.get('SELECT scope FROM catalog_corrections WHERE correction_version_id=?', [version.versionId]);
  if (correction?.scope === 'partial_barcodes')
    throw new AppError(
      'CATALOG_CORRECTION_REQUIRED',
      '部分条码来源描述错误需修正来源值或增加区分字段形成独立组后重新解析',
      409,
    );
  if (counts.conflictGroups > 0 || counts.invalidGroups > 0)
    throw new AppError(
      'CATALOG_CORRECTION_REQUIRED',
      counts.conflictGroups > 0
        ? `存在 ${counts.conflictGroups} 个归属冲突来源组，请先纠错或修文件`
        : `存在 ${counts.invalidGroups} 个失效对应来源组，请重新核对目标商品`,
      409,
    );
  if (command.publishKind === 'scan_ready' && counts.unmappedBarcodes > 0)
    throw new AppError(
      'CATALOG_SCAN_NOT_READY',
      `商品扫码可用发布要求完整目录所有条码都唯一对应有效商品（当前未映射 ${counts.unmappedBarcodes} 条）`,
      422,
    );
  const baseVersionId = version.correctionOfVersionId ?? version.baseVersionId;
  const previousEntries = baseVersionId ? await readEntries(db, baseVersionId) : [];
  const operationId = randomUUID();
  const revision = headRevision + 1;
  await db.run(
    "UPDATE catalog_versions SET status='published',published_at=UTC_TIMESTAMP(3),publish_kind=?,workflow_stage=NULL WHERE version_id=?",
    [command.publishKind, version.versionId],
  );
  await db.run(
    `INSERT INTO catalog_owner_heads(owner_code,active_version_id,revision,updated_at)
    VALUES(?,?,?,UTC_TIMESTAMP(3))
    ON DUPLICATE KEY UPDATE active_version_id=VALUES(active_version_id),revision=VALUES(revision),updated_at=VALUES(updated_at)`,
    [ownerCode, version.versionId, revision],
  );
  await markStaleCandidatesOnHeadChange(db, ownerCode, version.versionId, revision);
  // 全局映射记忆只随管理员发布写入：所有当前有效映射组一致写入。
  const memorySource = version.correctionOfVersionId !== null ? 'correction' : 'publish';
  let memoryWritten = 0;
  for (const state of states) {
    if (state.status !== 'mapped' || !state.product) continue;
    await db.run(
      `INSERT INTO catalog_group_mappings(owner_code,source_key_sha256,source_key_json,product_id,mapping_status,mapping_source,confirmed_by,confirmed_at,confirmed_version_id,revision)
       VALUES(?,?,?,?,'confirmed',?,?,UTC_TIMESTAMP(3),?,1)
       ON DUPLICATE KEY UPDATE source_key_json=VALUES(source_key_json),product_id=VALUES(product_id),mapping_status='confirmed',
         mapping_source=VALUES(mapping_source),confirmed_by=VALUES(confirmed_by),confirmed_at=VALUES(confirmed_at),
         confirmed_version_id=VALUES(confirmed_version_id),revision=revision+1`,
      [
        ownerCode,
        state.sourceKeySha256,
        sourceKeyDefinitionJson(rule.sourceKey, rule.normalization, state.sourceFields),
        state.product.id,
        memorySource,
        command.actor.username,
        version.versionId,
      ],
    );
    memoryWritten += 1;
  }
  // 已发布纠错：受影响、未撤回且尚未进入已确认趟/已确认实发的事实标待核对（追加标记，不改原事实）。
  let reviewMarks = 0;
  if (version.correctionOfVersionId !== null) {
    const oldByBarcode = new Map(previousEntries.map((entry) => [entry.barcode, entry]));
    const changed = entries
      .filter((entry) => {
        const old = oldByBarcode.get(entry.barcode);
        return old && ((old.productId ?? null) !== (entry.productId ?? null) || old.weightGrams !== entry.weightGrams);
      })
      .map((entry) => entry.barcode);
    const impact = await markCorrectionImpact(db, {
      ownerCode,
      catalogVersionId: version.correctionOfVersionId,
      barcodes: changed,
      note: '目录商品已纠正，原记录保留待核对',
    });
    reviewMarks = impact.facts + impact.jobItems + impact.pendingItems;
  }
  const deletedCount = version.diffCounts?.removed ?? 0;
  const result = catalogPublishResultSchema.parse({
    activeVersion: version.versionId,
    revision,
    operationId,
    publishedAt: (await getVersion(db, version.versionId)).publishedAt!,
    ownerCode,
    ownerVersionNo: version.ownerVersionNo,
    publishKind: command.publishKind,
    candidateRevision: version.candidateRevision,
    mappedCount: counts.mappedBarcodes,
    unmappedCount: counts.unmappedBarcodes,
    deletedCount,
  });
  await audit(db, command.actor, {
    action: version.correctionOfVersionId !== null ? 'catalog.correction.publish' : 'catalog.publish',
    targetId: operationId,
    before: { versionId: version.baseVersionId, ownerCode, activeVersion: headVersionId },
    after: {
      ...result,
      ownerCode,
      importScope: version.importScope,
      publishKind: command.publishKind,
      mappedCount: counts.mappedBarcodes,
      unmappedCount: counts.unmappedBarcodes,
      memoryWritten,
      reviewMarks,
      diffCounts: version.diffCounts,
      capabilityVersionId: version.capabilityVersionId,
      correctionOfVersionId: version.correctionOfVersionId,
      correctionReason: version.correctionReason,
    },
  });
  await saveCommand(db, 'catalog.publish', command.key, idemInput, command.actor, result);
  return result;
}
