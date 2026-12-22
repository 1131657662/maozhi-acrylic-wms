import { randomUUID } from 'node:crypto';
import {
  catalogP24UploadResultSchema,
  type CatalogP24UploadResult,
  type CatalogImportTask,
} from '@wms/contracts';
import type { Database } from '../../db/mysql.ts';
import { audit, type Actor } from '../../shared/audit.ts';
import { AppError } from '../../shared/errors.ts';
import { p24CatalogReady } from '../../db/schema-support.ts';
import { bytesHash, catalogContentHashV2, sourceSnapshotHashV2, type CatalogEntry } from './hash.ts';
import { catalogDiff, diffCounts } from './diff.ts';
import { getVersion, insertEntries, nextOwnerVersionNo, ownerHead, readEntries } from './repository.ts';
import { activeRule, assertP24CatalogReady, getRule } from './rules.ts';
import { parseP24CatalogFile, type ParsedCatalogRow } from './p24/parse.ts';
import {
  normalizeSourceFields,
  sourceGroupKeyHash,
  type RuleConfig,
} from './p24/source.ts';
import { businessProductCode, loadProducts, matchCandidateProducts, type ProductRecord } from './p24/products.ts';
import { loadGroupStates, mappingCounts } from './p24-candidates.ts';
import { resultFromTask, taskFromRow } from './p24-tasks.ts';
import { uploadCatalog } from './upload.ts';
import { effectiveOwnerCapability, loadOwnerPreferences } from '../owner-capability/service.ts';

export interface P24UploadCommand {
  ownerCode: string;
  fileName: string;
  bytes: Buffer;
  importScope?: 'full' | 'incremental';
  key: string;
  actor: Actor;
  ruleId?: string;
  /** 重建来源版本：仅用于重建场景（跳过自身 duplicate、审计记录），新候选始终基于当前 head。 */
  rebuildOfVersionId?: number;
}

async function taskRebuildMarker(
  db: Database,
  task: Record<string, unknown>,
): Promise<number | null> {
  if (!task.version_id) return null;
  const auditRow = await db.get(
    "SELECT after_json FROM operation_log WHERE action='catalog.upload' AND target_id=? ORDER BY id DESC LIMIT 1",
    [String(task.version_id)],
  );
  if (!auditRow) return null;
  let after: Record<string, unknown> | null = null;
  try {
    const parsed = typeof auditRow.after_json === 'string' ? JSON.parse(auditRow.after_json) : auditRow.after_json;
    if (parsed && typeof parsed === 'object') after = parsed as Record<string, unknown>;
  } catch {
    return null;
  }
  if (!after || String(after.taskId ?? '') !== String(task.id)) return null;
  const marker = after.rebuildOfVersionId;
  return marker === null || marker === undefined ? null : Number(marker);
}

function taskErrorPayload(error: unknown): { message: string; errors: Array<Record<string, unknown>>; truncated: boolean } {
  if (error instanceof AppError) {
    const data = (error.data ?? {}) as { errors?: unknown; truncated?: unknown };
    if (Array.isArray(data.errors))
      return { message: error.message, errors: data.errors as Array<Record<string, unknown>>, truncated: Boolean(data.truncated) };
    return {
      message: error.message,
      errors: [{ line: null, column: null, field: null, raw: null, reason: error.message }],
      truncated: false,
    };
  }
  return {
    message: error instanceof Error ? error.message : '文件解析失败',
    errors: [{ line: null, column: null, field: null, raw: null, reason: error instanceof Error ? error.message : '文件解析失败' }],
    truncated: false,
  };
}

async function loadTaskRow(db: Database, taskId: string) {
  return db.get(
    `SELECT t.*,r.rule_version AS rule_version FROM catalog_import_tasks t
     LEFT JOIN catalog_import_rules r ON r.id=t.rule_id WHERE t.id=?`,
    [taskId],
  );
}

interface GroupResolution {
  sourceKeySha256: string;
  status: 'mapped' | 'reuse' | 'conflict' | 'invalid' | 'pending';
  productId: string | null;
  mappingSource: string;
  product: ProductRecord | null;
}

function baseEntriesWithKeys(entries: CatalogEntry[], rule: RuleConfig): CatalogEntry[] {
  return entries.map((entry) => {
    if (entry.sourceGroupKey) return entry;
    const fields = entry.sourceFields ?? (entry.sourceSpec ? { description: entry.sourceSpec } : {});
    const sourceGroupKey = sourceGroupKeyHashCompat(rule, fields);
    return { ...entry, sourceFields: fields, sourceGroupKey };
  });
}

function sourceGroupKeyHashCompat(rule: RuleConfig, fields: Record<string, string | null>): string {
  return sourceGroupKeyHash(rule.sourceKey, rule.normalization, fields);
}

async function resolveGroups(
  db: Database,
  input: {
    ownerCode: string;
    rule: RuleConfig;
    entries: CatalogEntry[];
    currentEntries: CatalogEntry[];
  },
): Promise<{ entries: CatalogEntry[]; resolutions: GroupResolution[] }> {
  const { ownerCode, rule, entries, currentEntries } = input;
  const products = await loadProducts(db, ownerCode);
  const productById = new Map(products.map((product) => [product.id, product]));
  const memoryRows = await db.all(
    "SELECT source_key_sha256,product_id,mapping_status FROM catalog_group_mappings WHERE owner_code=? AND mapping_status='confirmed'",
    [ownerCode],
  );
  const memory = new Map(
    memoryRows.map((row) => [String(row.source_key_sha256), row.product_id == null ? null : String(row.product_id)]),
  );
  const currentByBarcode = new Map(currentEntries.map((entry) => [entry.barcode, entry]));
  const currentByGroup = new Map<string, CatalogEntry[]>();
  for (const entry of currentEntries) {
    const key = entry.sourceGroupKey ?? '';
    const list = currentByGroup.get(key) ?? [];
    list.push(entry);
    currentByGroup.set(key, list);
  }
  const groups = new Map<string, CatalogEntry[]>();
  for (const entry of entries) {
    const key = entry.sourceGroupKey ?? '';
    const list = groups.get(key) ?? [];
    list.push(entry);
    groups.set(key, list);
  }
  const resolvedById = new Map<string, GroupResolution>();
  const updatedEntries: CatalogEntry[] = [];
  for (const [key, groupEntries] of [...groups.entries()].sort(([a], [b]) => a.localeCompare(b))) {
    const fields = groupEntries[0]?.sourceFields ?? {};
    const memoryProductId = memory.get(key) ?? null;
    const memoryProduct = memoryProductId ? productById.get(memoryProductId) ?? null : null;
    const memoryInvalid =
      memoryProductId !== null &&
      (memoryProduct === null || !memoryProduct.active || memoryProduct.deleted || memoryProduct.ownerCode !== ownerCode);
    const memoryValid = memoryProductId !== null && !memoryInvalid && memoryProduct !== null;
    const oldProducts = new Set<string>();
    for (const entry of groupEntries) {
      const old = currentByBarcode.get(entry.barcode);
      if (old?.productId) oldProducts.add(old.productId);
    }
    for (const old of currentByGroup.get(key) ?? []) if (old.productId) oldProducts.add(old.productId);
    let resolution: GroupResolution;
    if (memoryInvalid) {
      resolution = { sourceKeySha256: key, status: 'invalid', productId: null, mappingSource: 'memory', product: null };
    } else if (oldProducts.size > 1) {
      resolution = { sourceKeySha256: key, status: 'conflict', productId: null, mappingSource: 'memory', product: null };
    } else if (memoryValid && oldProducts.size === 1 && !oldProducts.has(memoryProductId))
      resolution = { sourceKeySha256: key, status: 'conflict', productId: null, mappingSource: 'memory', product: null };
    else if (memoryValid) {
      resolution = {
        sourceKeySha256: key,
        status: 'reuse',
        productId: memoryProductId,
        mappingSource: 'memory',
        product: memoryProduct,
      };
    } else if (oldProducts.size === 1) {
      const product = productById.get([...oldProducts][0]!) ?? null;
      const valid = product !== null && product.active && !product.deleted && product.ownerCode === ownerCode;
      resolution = valid
        ? { sourceKeySha256: key, status: 'mapped', productId: product.id, mappingSource: 'reuse', product }
        : { sourceKeySha256: key, status: 'invalid', productId: product?.id ?? null, mappingSource: 'reuse', product };
    } else {
      const match = matchCandidateProducts(products, normalizeSourceFields(fields, rule.normalization));
      resolution = {
        sourceKeySha256: key,
        status: 'pending',
        productId: null,
        mappingSource: 'manual',
        product: null,
      };
      void match;
    }
    resolvedById.set(key, resolution);
    for (const entry of groupEntries) {
      const product = resolution.product;
      updatedEntries.push({
        ...entry,
        productId: product ? product.id : null,
        productNameSnapshot: product ? product.name : null,
        productModelSnapshot: product ? product.model : null,
        productExternalCodeSnapshot: product ? product.externalCode : null,
        productCodeSnapshot: product ? businessProductCode(product.code) : null,
        mappingSource: product ? resolution.mappingSource : null,
      });
    }
  }
  updatedEntries.sort((a, b) => Buffer.compare(Buffer.from(a.barcode), Buffer.from(b.barcode)));
  return { entries: updatedEntries, resolutions: [...resolvedById.values()] };
}

/**
 * P24 规则路径上传：接收即落 catalog_import_tasks；解析失败/中断保留失败任务与错误定位；
 * 解析→合并（全量/增量）→来源组/映射记忆复用→候选版本（validated + workflow_stage）→审计。
 */
export async function uploadP24Catalog(db: Database, command: P24UploadCommand): Promise<CatalogP24UploadResult> {
  await assertP24CatalogReady(db);
  const scope = command.importScope ?? 'full';
  const owner = await loadOwnerPreferences(db, command.ownerCode);
  if (!owner) throw new AppError('OWNER_NOT_FOUND', '货主不存在', 404);
  if (!owner.active) throw new AppError('OWNER_INACTIVE', '货主已停用，不能上传目录', 422);
  if (command.rebuildOfVersionId !== undefined) {
    const rebuilt = await db.get('SELECT owner_code,is_legacy FROM catalog_versions WHERE version_id=?', [
      command.rebuildOfVersionId,
    ]);
    if (!rebuilt)
      throw new AppError('CATALOG_REBUILD_UNAVAILABLE', '待重建版本不存在，请重新上传完整文件', 422);
    if (String(rebuilt.owner_code) !== command.ownerCode)
      throw new AppError('CATALOG_OWNER_MISMATCH', '只能重建本货主的历史版本', 422);
    if (Number(rebuilt.is_legacy) !== 0)
      throw new AppError('CATALOG_LEGACY_IMMUTABLE', '旧全局目录已停止更新，不能重建', 422);
  }
  const effective = await effectiveOwnerCapability(db, command.ownerCode);
  if (!effective.catalog.enabled)
    throw new AppError('OWNER_CATALOG_DISABLED', '该货主已关闭条码目录', 422);
  const rule = command.ruleId ? await getRule(db, command.ruleId) : await activeRule(db, command.ownerCode);
  if (!rule) throw new AppError('CATALOG_RULE_INACTIVE', '这位货主还没启用条码导入规则，请联系管理员设置后再上传。', 409);
  if (rule.ownerCode !== command.ownerCode) throw new AppError('CATALOG_RULE_INVALID', '导入规则不属于当前货主', 404);
  if (rule.status !== 'active')
    throw new AppError('CATALOG_RULE_INACTIVE', '所选导入规则未生效，请先由管理员启用', 409);
  const ruleConfig = {
    format: rule.format,
    fileOptions: rule.fileOptions,
    columns: rule.columns,
    weightUnit: rule.weightUnit,
    normalization: rule.normalization,
    sourceKey: rule.sourceKey,
  } as RuleConfig;
  const fileSha = bytesHash(command.bytes);
  const existingTask = await db.get('SELECT * FROM catalog_import_tasks WHERE idempotency_key=?', [command.key]);
  if (existingTask) {
    const requestedRebuild = command.rebuildOfVersionId ?? null;
    const existingRebuild =
      String(existingTask.status) === 'candidate_created' ? await taskRebuildMarker(db, existingTask) : null;
    const sameInput =
      String(existingTask.owner_code) === command.ownerCode &&
      String(existingTask.file_sha256) === fileSha &&
      String(existingTask.rule_id ?? '') === rule.ruleId &&
      String(existingTask.import_scope) === scope &&
      String(existingTask.file_name) === command.fileName &&
      (String(existingTask.status) !== 'candidate_created' || existingRebuild === requestedRebuild);
    if (!sameInput)
      throw new AppError('IDEMPOTENCY_CONFLICT', '这次提交已用于另一项不同的操作，请刷新页面后重新提交。', 409);
    if (String(existingTask.status) === 'failed') {
      const err = existingTask.error_json
        ? (typeof existingTask.error_json === 'string' ? JSON.parse(String(existingTask.error_json)) : existingTask.error_json)
        : { message: '文件解析失败' };
      throw new AppError('CATALOG_IMPORT_INVALID', String((err as { message?: string }).message ?? '文件解析失败'), 422, err as Record<string, unknown>);
    }
    return resultFromTask(db, (await loadTaskRow(db, String(existingTask.id)))!);
  }
  const taskId = randomUUID();
  await db.run(
    `INSERT INTO catalog_import_tasks(id,owner_code,idempotency_key,file_sha256,file_name,format,rule_id,import_scope,status,created_by,created_at,updated_at)
     VALUES(?,?,?,?,?,?,?,?,'received',?,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3))`,
    [taskId, command.ownerCode, command.key, fileSha, command.fileName, rule.format, rule.ruleId, scope, command.actor.username],
  );
  let parsed: ParsedCatalogRow[];
  try {
    parsed = await parseP24CatalogFile({ fileName: command.fileName, bytes: command.bytes, rule: ruleConfig });
  } catch (error) {
    const payload = taskErrorPayload(error);
    await db.run("UPDATE catalog_import_tasks SET status='failed',error_json=?,updated_at=UTC_TIMESTAMP(3) WHERE id=?", [
      JSON.stringify(payload),
      taskId,
    ]);
    throw error;
  }
  await db.run("UPDATE catalog_import_tasks SET status='parsed',updated_at=UTC_TIMESTAMP(3) WHERE id=?", [taskId]);
  try {
    return await db.transaction(async (tx) => {
      await tx.get("SELECT value FROM app_meta WHERE meta_key='identity' FOR UPDATE");
      await tx.get('SELECT code FROM master_owners WHERE code=? FOR UPDATE', [command.ownerCode]);
      const head = await ownerHead(tx, command.ownerCode);
      const currentEntries = head ? baseEntriesWithKeys(await readEntries(tx, head.versionId), ruleConfig) : [];
      const fileEntries: CatalogEntry[] = parsed.map((row) => ({
        barcode: row.barcode,
        sourceSpec: row.sourceSpec,
        rawWeightKg: row.rawWeightValue,
        weightGrams: row.weightGrams,
        legacyProductCode: null,
        productId: null,
        sourceProductCode: row.sourceFields.productCode ?? null,
        sourceGroupKey: row.sourceGroupKey,
        sourceFields: row.sourceFields,
        rawWeightValue: row.rawWeightValue,
        weightUnit: row.weightUnit,
        productNameSnapshot: null,
        productModelSnapshot: null,
        productExternalCodeSnapshot: null,
        productCodeSnapshot: null,
        mappingSource: null,
        sourceRowNo: row.rowNo,
      }));
      const fileBarcodes = new Set(fileEntries.map((entry) => entry.barcode));
      let merged: CatalogEntry[];
      if (scope === 'incremental' && head) {
        const inherited = currentEntries.filter((entry) => !fileBarcodes.has(entry.barcode));
        merged = [...inherited, ...fileEntries].sort((a, b) => Buffer.compare(Buffer.from(a.barcode), Buffer.from(b.barcode)));
      } else merged = fileEntries;
      const snapshotRows = merged.map((entry) => ({
        barcode: entry.barcode,
        sourceFields: entry.sourceFields ?? null,
        rawWeightValue: entry.rawWeightValue ?? entry.rawWeightKg ?? null,
        weightUnit: entry.weightUnit ?? null,
        weightGrams: entry.weightGrams,
        sourceRowNo: entry.sourceRowNo ?? null,
      }));
      const sourceSnapshotSha256 = sourceSnapshotHashV2({
        ownerCode: command.ownerCode,
        ruleId: rule.ruleId,
        ruleVersion: rule.ruleVersion,
        sourceKeyDefSha256: rule.sourceKeyDefSha256,
        format: rule.format,
        rows: snapshotRows,
      });
      const resolved = await resolveGroups(tx, {
        ownerCode: command.ownerCode,
        rule: ruleConfig,
        entries: merged,
        currentEntries,
      });
      const entries = resolved.entries;
      const contentSha = catalogContentHashV2(entries, {
        ownerCode: command.ownerCode,
        ruleId: rule.ruleId,
        ruleVersion: rule.ruleVersion,
        sourceKeyDefSha256: rule.sourceKeyDefSha256,
        contentSchemaVersion: 'p24-content-v1',
      });
      const existingVersion = await tx.get(
        `SELECT version_id,status FROM catalog_versions v
         WHERE v.owner_code=? AND v.is_legacy=0 AND v.status<>'staging' AND v.content_sha256=?
           AND v.content_schema_version='p24-content-v1' AND v.content_sha256 IS NOT NULL
           AND NOT EXISTS (SELECT 1 FROM catalog_candidate_abandons a WHERE a.version_id=v.version_id)
           ${command.rebuildOfVersionId !== undefined ? 'AND v.version_id<>?' : ''}
         ORDER BY v.version_id DESC LIMIT 1`,
        command.rebuildOfVersionId !== undefined
          ? [command.ownerCode, contentSha, command.rebuildOfVersionId]
          : [command.ownerCode, contentSha],
      );
      // 重建始终基于当前 head 生成新候选（不因与自身/历史同内容而返回 duplicate）；非重建路径语义不变。
      if (existingVersion && command.rebuildOfVersionId === undefined) {
        const matchedVersionId = Number(existingVersion.version_id);
        await tx.run(
          "UPDATE catalog_import_tasks SET status='candidate_created',version_id=?,updated_at=UTC_TIMESTAMP(3) WHERE id=?",
          [matchedVersionId, taskId],
        );
        const row = await loadTaskRow(tx, taskId);
        return resultFromTask(tx, row!, true, matchedVersionId);
      }
      const ownerVersionNo = await nextOwnerVersionNo(tx, command.ownerCode);
      const diff = diffCounts(catalogDiff(currentEntries, entries));
      const baseVersionId = head?.versionId ?? null;
      const baseRevision = head?.revision ?? 0;
      const uploadUuid = command.key;
      await tx.run(
        `INSERT INTO catalog_versions(upload_uuid,owner_code,owner_version_no,is_legacy,capability_version_id,
          rule_id,rule_version,import_scope,candidate_revision,source_snapshot_sha256,merged_base_version_id,
          base_version_id,base_revision,status,source_kind,source_name,source_encoding,source_sha256,content_sha256,
          parser_version,source_bytes,entry_count,spec_count,diff_json,actor,created_at,workflow_stage,content_schema_version)
         VALUES(?,?,?,0,NULL,?,?,?,0,?,?,?,?,'validated','upload',?,?,?,?,?,?,?,?,?,?,UTC_TIMESTAMP(3),?,'p24-content-v1')`,
        [
          uploadUuid,
          command.ownerCode,
          ownerVersionNo,
          rule.ruleId,
          rule.ruleVersion,
          scope,
          sourceSnapshotSha256,
          scope === 'incremental' && head ? head.versionId : null,
          baseVersionId,
          baseRevision,
          command.fileName,
          rule.fileOptions.encoding ?? 'binary',
          fileSha,
          contentSha,
          `p24-${rule.format.slice(0, 10)}`,
          command.bytes,
          entries.length,
          new Set(entries.map((entry) => entry.sourceSpec)).size,
          JSON.stringify(diff),
          command.actor.username,
          'awaiting_mapping',
        ],
      );
      const inserted = await tx.get('SELECT version_id FROM catalog_versions WHERE upload_uuid=?', [uploadUuid]);
      const versionId = Number(inserted!.version_id);
      await insertEntries(tx, versionId, entries);
      for (const resolution of resolved.resolutions) {
        await tx.run(
          `INSERT INTO catalog_candidate_group_mappings(version_id,source_key_sha256,product_id,mapping_status,mapping_source,updated_by,updated_at,revision)
           VALUES(?,?,?,?,?,?,UTC_TIMESTAMP(3),0)
           ON DUPLICATE KEY UPDATE product_id=VALUES(product_id),mapping_status=VALUES(mapping_status),mapping_source=VALUES(mapping_source),updated_by=VALUES(updated_by),updated_at=VALUES(updated_at)`,
          [
            versionId,
            resolution.sourceKeySha256,
            resolution.productId,
            resolution.status,
            resolution.mappingSource,
            command.actor.username,
          ],
        );
      }
      const version = await getVersion(tx, versionId);
      const states = await loadGroupStates(tx, version, ruleConfig);
      const counts = mappingCounts(states.states);
      const stage =
        counts.totalGroups > 0 && counts.mappedGroups === counts.totalGroups && counts.conflictGroups === 0 && counts.invalidGroups === 0
          ? 'awaiting_review'
          : 'awaiting_mapping';
      await tx.run('UPDATE catalog_versions SET workflow_stage=? WHERE version_id=?', [stage, versionId]);
      await tx.run(
        "UPDATE catalog_import_tasks SET status='candidate_created',version_id=?,updated_at=UTC_TIMESTAMP(3) WHERE id=?",
        [versionId, taskId],
      );
      const finalVersion = await getVersion(tx, versionId);
      const mappedCount = entries.filter((entry) => entry.productId).length;
      const unmappedCount = entries.length - mappedCount;
      await audit(tx, command.actor, {
        action: 'catalog.upload',
        targetId: String(versionId),
        before: { activeVersion: baseVersionId, ownerCode: command.ownerCode },
        after: {
          versionId,
          ownerCode: command.ownerCode,
          ownerVersionNo,
          ruleId: rule.ruleId,
          ruleVersion: rule.ruleVersion,
          importScope: scope,
          sourceSnapshotSha256,
          contentSha256: contentSha,
          taskId,
          entryCount: entries.length,
          groupCount: counts.totalGroups,
          mappedCount,
          unmappedCount,
          rebuildOfVersionId: command.rebuildOfVersionId ?? null,
        },
      });
      const row = await loadTaskRow(tx, taskId);
      const task = taskFromRow(row!) as CatalogImportTask;
      return catalogP24UploadResultSchema.parse({
        uploadId: command.key,
        duplicate: false,
        matchedVersionId: null,
        message: stage === 'awaiting_review' ? '文件已解析并完成映射复用，请核对后发布' : '文件已解析，请核对来源组并完成商品对应',
        version: finalVersion,
        ownerCode: command.ownerCode,
        ownerVersionNo,
        capabilityVersionId: null,
        mappedCount,
        unmappedCount,
        task,
      });
    });
  } catch (error) {
    if (error instanceof AppError && error.code === 'IDEMPOTENCY_CONFLICT') {
      await db.run("UPDATE catalog_import_tasks SET status='failed',error_json=?,updated_at=UTC_TIMESTAMP(3) WHERE id=?", [
        JSON.stringify(taskErrorPayload(error)),
        taskId,
      ]);
    }
    const current = await db.get('SELECT status FROM catalog_import_tasks WHERE id=?', [taskId]);
    if (current && String(current.status) !== 'candidate_created' && String(current.status) !== 'failed') {
      const payload = taskErrorPayload(error);
      await db.run("UPDATE catalog_import_tasks SET status='failed',error_json=?,updated_at=UTC_TIMESTAMP(3) WHERE id=?", [
        JSON.stringify(payload),
        taskId,
      ]);
    }
    throw error;
  }
}

/**
 * 旧 `whitespace_txt_v1` 兼容路径（未建生效规则时）：复用既有 uploadCatalog 语义，
 * P24 迁移后同时持久化上传任务（成功/失败均可查）；旧幂等结果继续兼容。
 */
export async function uploadLegacyCatalogWithTask(
  db: Database,
  command: Parameters<typeof uploadCatalog>[1],
): Promise<CatalogP24UploadResult> {
  if (!(await p24CatalogReady(db))) {
    const result = await uploadCatalog(db, command);
    return catalogP24UploadResultSchema.parse({ ...result, task: null });
  }
  const fileSha = bytesHash(command.bytes);
  const existing = await db.get('SELECT * FROM catalog_import_tasks WHERE idempotency_key=?', [command.key]);
  if (existing) {
    if (
      String(existing.owner_code) !== command.ownerCode ||
      String(existing.file_sha256) !== fileSha ||
      String(existing.format) !== 'whitespace_txt_v1'
    )
      throw new AppError('IDEMPOTENCY_CONFLICT', '这次提交已用于另一项不同的操作，请刷新页面后重新提交。', 409);
    if (String(existing.status) === 'failed') {
      const err = existing.error_json
        ? typeof existing.error_json === 'string'
          ? JSON.parse(String(existing.error_json))
          : existing.error_json
        : { message: '文件解析失败' };
      throw new AppError('CATALOG_FILE_INVALID', String((err as { message?: string }).message ?? '文件解析失败'), 422, err as Record<string, unknown>);
    }
    const result = await uploadCatalog(db, command);
    return catalogP24UploadResultSchema.parse({ ...result, task: taskFromRow((await loadTaskRow(db, String(existing.id)))!) });
  }
  const taskId = randomUUID();
  await db.run(
    `INSERT INTO catalog_import_tasks(id,owner_code,idempotency_key,file_sha256,file_name,format,rule_id,import_scope,status,created_by,created_at,updated_at)
     VALUES(?,?,?,?,?,'whitespace_txt_v1',NULL,'full','received',?,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3))`,
    [taskId, command.ownerCode, command.key, fileSha, command.fileName, command.actor.username],
  );
  try {
    const result = await uploadCatalog(db, command);
    const versionId = result.version?.versionId ?? result.matchedVersionId ?? null;
    await db.run(
      "UPDATE catalog_import_tasks SET status='candidate_created',version_id=?,updated_at=UTC_TIMESTAMP(3) WHERE id=?",
      [versionId, taskId],
    );
    const task = taskFromRow((await loadTaskRow(db, taskId))!);
    return catalogP24UploadResultSchema.parse({ ...result, task });
  } catch (error) {
    const payload = taskErrorPayload(error);
    await db.run("UPDATE catalog_import_tasks SET status='failed',error_json=?,updated_at=UTC_TIMESTAMP(3) WHERE id=?", [
      JSON.stringify(payload),
      taskId,
    ]);
    throw error;
  }
}
