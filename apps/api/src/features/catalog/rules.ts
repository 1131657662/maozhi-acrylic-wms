import { randomUUID } from 'node:crypto';
import {
  catalogImportRuleActivateResultSchema,
  catalogImportRuleCreateResultSchema,
  catalogImportRuleListSchema,
  catalogImportRuleSchema,
  catalogRuleKeyImpactSchema,
  catalogRuleKeyMigrationResultSchema,
  type CatalogImportRule,
  type CatalogImportRuleActivateInput,
  type CatalogImportRuleCreate,
} from '@wms/contracts';
import type { Database, Row } from '../../db/mysql.ts';
import { isoDate } from '../../db/dates.ts';
import { p24CatalogReady } from '../../db/schema-support.ts';
import { audit, type Actor } from '../../shared/audit.ts';
import { AppError, ensureStatus } from '../../shared/errors.ts';
import { hash } from '../../shared/hash.ts';
import { replayCommand, saveCommand } from '../../shared/idempotency.ts';
import { loadOwnerPreferences } from '../owner-capability/service.ts';
import type { RuleConfig } from './p24/source.ts';
import { sourceKeyDefinitionSha256 } from './p24/source.ts';
import { markStaleCandidatesOnRuleChange } from './stale.ts';
import { computeKeyMigrationPlan, migrateSafeGroupMappings } from './rule-key-migration.ts';

export async function assertP24CatalogReady(db: Database): Promise<void> {
  if (!(await p24CatalogReady(db)))
    throw new AppError('SCHEMA_NOT_MIGRATED', '条码目录还需完成升级，请联系系统维护人员处理后再试', 409);
}

function parseJson(value: unknown): unknown {
  if (value === null || value === undefined) return null;
  return typeof value === 'string' ? JSON.parse(value) : value;
}

export function ruleConfigFromRow(row: Row): RuleConfig {
  return {
    format: String(row.format) as RuleConfig['format'],
    fileOptions: parseJson(row.file_options_json) as RuleConfig['fileOptions'],
    columns: parseJson(row.columns_json) as RuleConfig['columns'],
    weightUnit: (row.weight_unit ?? null) as RuleConfig['weightUnit'],
    normalization: parseJson(row.normalization_json) as RuleConfig['normalization'],
    sourceKey: parseJson(row.source_key_json) as RuleConfig['sourceKey'],
  };
}

export function ruleFromRow(row: Row): CatalogImportRule {
  return catalogImportRuleSchema.parse({
    ruleId: String(row.rule_id ?? row.id),
    ownerCode: String(row.owner_code),
    ruleVersion: Number(row.rule_version),
    status: String(row.status),
    ...ruleConfigFromRow(row),
    sourceKeyDefSha256: String(row.source_key_def_sha256),
    configSha256: String(row.config_sha256),
    note: row.note === null || row.note === undefined ? null : String(row.note),
    createdBy: String(row.created_by),
    createdAt: isoDate(row.created_at),
    supersededAt: row.superseded_at === null || row.superseded_at === undefined ? null : isoDate(row.superseded_at),
  });
}

function configDigest(input: {
  format: string;
  fileOptions: unknown;
  columns: unknown;
  weightUnit: string | null;
  normalization: unknown;
  sourceKey: unknown;
}): string {
  return hash(
    JSON.stringify([
      'p24-rule-config-v1',
      input.format,
      input.fileOptions,
      input.columns,
      input.weightUnit,
      input.normalization,
      input.sourceKey,
    ]),
  );
}

export async function listImportRules(db: Database, ownerCode: string) {
  await assertP24CatalogReady(db);
  const owner = await loadOwnerPreferences(db, ownerCode);
  if (!owner) throw new AppError('OWNER_NOT_FOUND', '货主不存在', 404);
  const head = await db.get('SELECT active_rule_id,revision FROM catalog_import_rule_heads WHERE owner_code=?', [ownerCode]);
  const rows = await db.all('SELECT * FROM catalog_import_rules WHERE owner_code=? ORDER BY rule_version DESC', [ownerCode]);
  return catalogImportRuleListSchema.parse({
    ownerCode,
    activeRuleId: head?.active_rule_id ? String(head.active_rule_id) : null,
    headRevision: Number(head?.revision ?? 0),
    items: rows.map(ruleFromRow),
  });
}

export async function createImportRule(
  db: Database,
  command: { input: CatalogImportRuleCreate; key: string; actor: Actor },
) {
  await assertP24CatalogReady(db);
  const input = command.input;
  return db.transaction(async (tx) => {
    await tx.get("SELECT value FROM app_meta WHERE meta_key='identity' FOR UPDATE");
    const replay = await replayCommand(
      tx,
      'catalog.rule.save',
      command.key,
      input,
      command.actor,
      catalogImportRuleCreateResultSchema,
    );
    if (replay) return replay;
    const owner = await loadOwnerPreferences(tx, input.ownerCode);
    if (!owner) throw new AppError('OWNER_NOT_FOUND', '货主不存在', 404);
    if (!owner.active) throw new AppError('OWNER_INACTIVE', '货主已停用，不能创建导入规则', 422);
    const head = await tx.get('SELECT active_rule_id,revision FROM catalog_import_rule_heads WHERE owner_code=? FOR UPDATE', [
      input.ownerCode,
    ]);
    const latest = await tx.get('SELECT MAX(rule_version) AS version FROM catalog_import_rules WHERE owner_code=?', [
      input.ownerCode,
    ]);
    const ruleVersion = Number(latest?.version ?? 0) + 1;
    const ruleId = randomUUID();
    const keyDefSha = sourceKeyDefinitionSha256(input.sourceKey, input.normalization);
    const configSha = configDigest(input);
    await tx.run(
      `INSERT INTO catalog_import_rules(id,owner_code,rule_version,status,format,file_options_json,columns_json,
        weight_unit,normalization_json,source_key_json,source_key_def_sha256,config_sha256,note,created_by,created_at)
       VALUES(?,?,?,'draft',?,?,?,?,?,?,?,?,?,?,UTC_TIMESTAMP(3))`,
      [
        ruleId,
        input.ownerCode,
        ruleVersion,
        input.format,
        JSON.stringify(input.fileOptions),
        JSON.stringify(input.columns),
        input.weightUnit,
        JSON.stringify(input.normalization),
        JSON.stringify(input.sourceKey),
        keyDefSha,
        configSha,
        input.note,
        command.actor.username,
      ],
    );
    const row = await tx.get('SELECT * FROM catalog_import_rules WHERE id=?', [ruleId]);
    const result = catalogImportRuleCreateResultSchema.parse({
      rule: ruleFromRow(row!),
      headRevision: Number(head?.revision ?? 0),
    });
    await audit(tx, command.actor, {
      action: 'catalog.rule.save',
      targetId: ruleId,
      before: { ownerCode: input.ownerCode, activeRuleId: head?.active_rule_id ?? null },
      after: {
        ruleId,
        ownerCode: input.ownerCode,
        ruleVersion,
        format: input.format,
        weightUnit: input.weightUnit,
        sourceKeyDefSha256: keyDefSha,
        configSha256: configSha,
        status: 'draft',
      },
    });
    await saveCommand(tx, 'catalog.rule.save', command.key, input, command.actor, result);
    return result;
  });
}

export async function activateImportRule(
  db: Database,
  command: { ruleId: string; input: CatalogImportRuleActivateInput; key: string; actor: Actor },
) {
  await assertP24CatalogReady(db);
  const { ruleId, input } = command;
  return db.transaction(async (tx) => {
    await tx.get("SELECT value FROM app_meta WHERE meta_key='identity' FOR UPDATE");
    const idemInput = {
      ruleId,
      expectedRevision: input.expectedRevision,
      confirmEquivalent: input.confirmEquivalent,
      ...(input.confirmKeyMigration ? { confirmKeyMigration: true } : {}),
    };
    const replay = await replayCommand(
      tx,
      'catalog.rule.activate',
      command.key,
      idemInput,
      command.actor,
      catalogImportRuleActivateResultSchema,
    );
    if (replay) return replay;
    const row = await tx.get('SELECT * FROM catalog_import_rules WHERE id=? FOR UPDATE', [ruleId]);
    if (!row) throw new AppError('CATALOG_RULE_INVALID', '导入规则不存在', 404);
    const ownerCode = String(row.owner_code);
    const owner = await loadOwnerPreferences(tx, ownerCode);
    if (!owner) throw new AppError('OWNER_NOT_FOUND', '货主不存在', 404);
    if (!owner.active) throw new AppError('OWNER_INACTIVE', '货主已停用，不能启用导入规则', 422);
    const head = await tx.get('SELECT active_rule_id,revision FROM catalog_import_rule_heads WHERE owner_code=? FOR UPDATE', [
      ownerCode,
    ]);
    const currentRevision = Number(head?.revision ?? 0);
    ensureStatus(
      input.expectedRevision === currentRevision,
      'CATALOG_RULE_CHANGED',
      '导入规则已被他人变更，请刷新后重试',
      409,
    );
    const status = String(row.status);
    if (status === 'active' && String(head?.active_rule_id) === ruleId)
      throw new AppError('CATALOG_RULE_INVALID', '该导入规则已是当前生效规则', 422);
    if (status === 'superseded')
      throw new AppError('CATALOG_RULE_INVALID', '已取代的规则不能再次启用，请创建新版本', 422);
    const previous = head?.active_rule_id
      ? await tx.get('SELECT * FROM catalog_import_rules WHERE id=?', [String(head.active_rule_id)])
      : undefined;
    const newKeyDef = String(row.source_key_def_sha256);
    const previousKeyDef = previous ? String(previous.source_key_def_sha256) : null;
    const sourceKeyDefinitionChanged = previousKeyDef !== null && previousKeyDef !== newKeyDef;
    const equivalentToPrevious =
      previous !== undefined && previousKeyDef === newKeyDef && String(previous.config_sha256) !== String(row.config_sha256);
    if (equivalentToPrevious && !input.confirmEquivalent)
      throw new AppError(
        'CATALOG_RULE_INVALID',
        '仅列位置/表头变化：请确认规则等价（保留既有映射）后再启用',
        422,
      );
    if (previous)
      await tx.run(
        "UPDATE catalog_import_rules SET status='superseded',superseded_at=UTC_TIMESTAMP(3) WHERE id=? AND status<>'superseded'",
        [String(previous.id)],
      );
    await tx.run("UPDATE catalog_import_rules SET status='active' WHERE id=?", [ruleId]);
    const nextRevision = currentRevision + 1;
    await tx.run(
      `INSERT INTO catalog_import_rule_heads(owner_code,active_rule_id,revision,updated_at)
       VALUES(?,?,?,UTC_TIMESTAMP(3))
       ON DUPLICATE KEY UPDATE active_rule_id=VALUES(active_rule_id),revision=VALUES(revision),updated_at=VALUES(updated_at)`,
      [ownerCode, ruleId, nextRevision],
    );
    const staleCandidates = await markStaleCandidatesOnRuleChange(tx, ownerCode, ruleId);
    const targetConfig = ruleConfigFromRow(row);
    let keyMigration = catalogRuleKeyMigrationResultSchema.parse({
      confirmRequested: input.confirmKeyMigration,
      executed: false,
    });
    if (sourceKeyDefinitionChanged) {
      const plan = await computeKeyMigrationPlan(tx, { ownerCode, targetConfig });
      const migrated = input.confirmKeyMigration
        ? await migrateSafeGroupMappings(tx, plan, {
            ownerCode,
            targetConfig,
            currentVersionId: plan.currentVersionId,
            actorUsername: command.actor.username,
          })
        : { groups: 0, barcodes: 0 };
      keyMigration = catalogRuleKeyMigrationResultSchema.parse({
        confirmRequested: input.confirmKeyMigration,
        executed: input.confirmKeyMigration,
        safeGroups: plan.safeGroups,
        safeBarcodes: plan.safeBarcodes,
        migratedGroups: migrated.groups,
        migratedBarcodes: migrated.barcodes,
        skippedGroups: input.confirmKeyMigration ? 0 : plan.safeGroups,
        skippedBarcodes: input.confirmKeyMigration ? 0 : plan.safeBarcodes,
        conflictGroups: plan.conflictGroups,
        conflictBarcodes: plan.conflictBarcodes,
        unmappedGroups: plan.unmappedGroups,
        unmappedBarcodes: plan.unmappedBarcodes,
        unmappableGroups: plan.unmappableGroups,
        unmappableBarcodes: plan.unmappableBarcodes,
      });
    }
    const updated = await tx.get('SELECT * FROM catalog_import_rules WHERE id=?', [ruleId]);
    const result = catalogImportRuleActivateResultSchema.parse({
      rule: ruleFromRow(updated!),
      headRevision: nextRevision,
      supersededRuleId: previous ? String(previous.id) : null,
      mappingImpact: {
        sourceKeyDefinitionChanged,
        equivalentToPrevious,
        confirmedEquivalent: input.confirmEquivalent,
        staleCandidates,
        keyMigration,
      },
    });
    await audit(tx, command.actor, {
      action: 'catalog.rule.activate',
      targetId: ruleId,
      before: { ownerCode, activeRuleId: previous ? String(previous.id) : null, headRevision: currentRevision },
      after: {
        ownerCode,
        activeRuleId: ruleId,
        ruleVersion: Number(row.rule_version),
        headRevision: nextRevision,
        sourceKeyDefSha256: newKeyDef,
        sourceKeyDefinitionChanged,
        equivalentToPrevious,
        confirmedEquivalent: input.confirmEquivalent,
        keyMigration,
      },
    });
    await saveCommand(tx, 'catalog.rule.activate', command.key, idemInput, command.actor, result);
    return result;
  });
}

/**
 * 规则来源键影响只读预演：GET /catalog/import-rules/:ruleId/key-impact?ownerCode=
 * 以货主当前已发布 head 的旧键组按目标规则重新计算新键，返回分裂/合并/冲突/安全迁移/无映射/不可计算计数；
 * 不写映射、不改目录。
 */
export async function ruleKeyImpact(db: Database, input: { ruleId: string; ownerCode: string }) {
  await assertP24CatalogReady(db);
  const row = await db.get('SELECT * FROM catalog_import_rules WHERE id=?', [input.ruleId]);
  if (!row) throw new AppError('CATALOG_RULE_INVALID', '导入规则不存在', 404);
  if (String(row.owner_code) !== input.ownerCode)
    throw new AppError('CATALOG_RULE_INVALID', '导入规则不属于该货主', 422);
  const head = await db.get('SELECT active_rule_id FROM catalog_import_rule_heads WHERE owner_code=?', [input.ownerCode]);
  const previous = head?.active_rule_id
    ? await db.get('SELECT * FROM catalog_import_rules WHERE id=?', [String(head.active_rule_id)])
    : undefined;
  const targetKeyDef = String(row.source_key_def_sha256);
  const previousKeyDef = previous ? String(previous.source_key_def_sha256) : null;
  const sourceKeyDefinitionChanged = previousKeyDef !== null && previousKeyDef !== targetKeyDef;
  const targetConfig = ruleConfigFromRow(row);
  const plan = await computeKeyMigrationPlan(db, { ownerCode: input.ownerCode, targetConfig });
  return catalogRuleKeyImpactSchema.parse({
    ownerCode: input.ownerCode,
    ruleId: String(row.id),
    ruleVersion: Number(row.rule_version),
    currentVersionId: plan.currentVersionId,
    currentOwnerVersionNo: plan.currentOwnerVersionNo,
    previousRuleId: previous ? String(previous.id) : null,
    previousSourceKeyDefSha256: previousKeyDef,
    targetSourceKeyDefSha256: targetKeyDef,
    sourceKeyDefinitionChanged,
    totalOldGroups: plan.totalOldGroups,
    totalNewGroups: plan.totalNewGroups,
    totalBarcodes: plan.totalBarcodes,
    computableOldGroups: plan.computableOldGroups,
    splits: plan.splits,
    merges: plan.merges,
    safeGroups: plan.safeGroups,
    safeBarcodes: plan.safeBarcodes,
    conflictGroups: plan.conflictGroups,
    conflictBarcodes: plan.conflictBarcodes,
    unmappedGroups: plan.unmappedGroups,
    unmappedBarcodes: plan.unmappedBarcodes,
    unmappableGroups: plan.unmappableGroups,
    unmappableBarcodes: plan.unmappableBarcodes,
    conflicts: plan.conflicts,
    conflictsTruncated: plan.conflictsTruncated,
    requiresKeyMigrationConfirmation: sourceKeyDefinitionChanged,
  });
}

export async function activeRule(db: Database, ownerCode: string): Promise<CatalogImportRule | null> {
  const row = await db.get(
    `SELECT r.* FROM catalog_import_rule_heads h JOIN catalog_import_rules r ON r.id=h.active_rule_id
     WHERE h.owner_code=?`,
    [ownerCode],
  );
  return row ? ruleFromRow(row) : null;
}

export async function getRule(db: Database, ruleId: string): Promise<CatalogImportRule | null> {
  const row = await db.get('SELECT * FROM catalog_import_rules WHERE id=?', [ruleId]);
  return row ? ruleFromRow(row) : null;
}

export function isRuleActiveFor(db: Database, ruleId: string, ownerCode: string): Promise<boolean> {
  return db
    .get('SELECT 1 AS hit FROM catalog_import_rule_heads WHERE owner_code=? AND active_rule_id=?', [ownerCode, ruleId])
    .then((row) => Boolean(row));
}
