import { randomUUID } from 'node:crypto';
import {
  masterOptionLegacyApplySchema,
  masterOptionLegacyPlanSchema,
  masterOptionLegacyPreviewSchema,
  masterOptionProductColumns,
  masterOptionTypes,
  type MasterOptionLegacyAction,
  type MasterOptionLegacyApply,
  type MasterOptionLegacyValue,
  type MasterOptionType,
} from '@wms/contracts';
import type { Database } from '../../../db/mysql.ts';
import { isoDate } from '../../../db/dates.ts';
import { audit, type Actor } from '../../../shared/audit.ts';
import { AppError } from '../../../shared/errors.ts';
import { optionKey, requireMasterConfigReady } from './service.ts';

interface OptionCandidate {
  id: string;
  type: MasterOptionType;
  name: string;
  active: boolean;
}

interface ResolvedAction {
  type: MasterOptionType;
  value: string;
  action: MasterOptionLegacyAction['action'];
  targetName: string | null;
  affectedRows: number;
  valid: boolean;
  message?: string;
}

/** 四列中每个 distinct 历史值 + 使用商品数（sku-spec 条码目录规格不算商品）。 */
async function distinctProductValues(db: Database): Promise<Map<string, number>> {
  const counts = new Map<string, number>();
  for (const type of masterOptionTypes) {
    const column = masterOptionProductColumns[type];
    const rows = await db.all(
      `SELECT ${column} AS value, COUNT(*) AS n FROM master_products
       WHERE source_del_flag=0 AND source_kind<>'sku-spec' AND ${column} IS NOT NULL AND ${column}<>''
       GROUP BY ${column}`,
    );
    for (const row of rows) counts.set(optionKey(type, String(row.value)), Number(row.n));
  }
  return counts;
}

async function optionCandidates(db: Database): Promise<{ byKey: Map<string, OptionCandidate>; byId: Map<string, OptionCandidate> }> {
  const byKey = new Map<string, OptionCandidate>();
  const byId = new Map<string, OptionCandidate>();
  for (const row of await db.all('SELECT id,type,name,active FROM master_options')) {
    const candidate: OptionCandidate = {
      id: String(row.id),
      type: String(row.type) as MasterOptionType,
      name: String(row.name),
      active: Number(row.active) === 1,
    };
    byKey.set(optionKey(candidate.type, candidate.name), candidate);
    byId.set(candidate.id, candidate);
  }
  return { byKey, byId };
}

/** 只读列出存量自由文本；不自动合并、不静默丢弃任何值。 */
export async function listLegacyOptionValues(
  db: Database,
): Promise<{ generatedAt: string; items: MasterOptionLegacyValue[]; totalRows: number }> {
  await requireMasterConfigReady(db);
  return db.readSnapshot(async (tx) => {
    const values = await distinctProductValues(tx);
    const { byKey } = await optionCandidates(tx);
    const items: MasterOptionLegacyValue[] = [];
    for (const type of masterOptionTypes) {
      for (const [key, usageCount] of values) {
        const [valueType, value] = key.split('\u0000');
        if (valueType !== type) continue;
        const option = byKey.get(key);
        items.push({
          type,
          value: value ?? '',
          usageCount,
          optionId: option?.id ?? null,
          optionActive: option ? option.active : null,
        });
      }
    }
    items.sort((left, right) =>
      left.type === right.type
        ? right.usageCount - left.usageCount || left.value.localeCompare(right.value)
        : masterOptionTypes.indexOf(left.type) - masterOptionTypes.indexOf(right.type),
    );
    const stamp = await tx.get('SELECT UTC_TIMESTAMP(3) AS at');
    return {
      generatedAt: isoDate(stamp?.at),
      items,
      totalRows: items.reduce((sum, item) => sum + item.usageCount, 0),
    };
  });
}

async function resolveActions(db: Database, actions: MasterOptionLegacyAction[]): Promise<ResolvedAction[]> {
  const values = await distinctProductValues(db);
  const { byKey, byId } = await optionCandidates(db);
  const seen = new Set<string>();
  return actions.map((action) => {
    const key = optionKey(action.type, action.value);
    const resolved: ResolvedAction = {
      type: action.type,
      value: action.value,
      action: action.action,
      targetName: null,
      affectedRows: values.get(key) ?? 0,
      valid: true,
    };
    const fail = (message: string) => ({ ...resolved, valid: false, message });
    if (seen.has(key)) return fail('同一历史值重复提交，请合并为一项');
    seen.add(key);
    if (action.action === 'map') {
      if (!action.optionId) return fail('请选择要映射到的字典项');
      if (action.newName) return fail('映射到已有项时不能填写新名称');
      const option = byId.get(action.optionId);
      if (!option || option.type !== action.type) return fail('目标字典项不存在或类型不匹配');
      if (!option.active) return fail('目标字典项已停用，请先在字典页启用或改为新建');
      resolved.targetName = option.name;
      return resolved;
    }
    if (action.action === 'create') {
      if (action.optionId) return fail('新建项并映射时不能同时指定已有字典项');
      const name = action.newName ?? action.value;
      const existing = byKey.get(optionKey(action.type, name));
      if (existing && !existing.active) return fail(`同类型下已存在停用字典项「${name}」，请先启用或改用映射`);
      // 已存在启用项时按已有项映射：可安全重跑，不重复建项。
      resolved.targetName = name;
      if (existing) resolved.message = `同类型下已有启用字典项「${name}」，将按已有项映射`;
      return resolved;
    }
    if (action.optionId || action.newName) return fail('保留历史值时不能指定字典项或新名称');
    return resolved;
  });
}

/** 预览影响行数：只读，不建项、不改商品。 */
export async function previewLegacyOptionMapping(db: Database, input: unknown) {
  await requireMasterConfigReady(db);
  const plan = masterOptionLegacyPlanSchema.parse(input);
  const items = await resolveActions(db, plan.actions);
  return masterOptionLegacyPreviewSchema.parse({
    items,
    totalAffected: items.filter((item) => item.valid && item.action !== 'keep').reduce((sum, item) => sum + item.affectedRows, 0),
    invalid: items.filter((item) => !item.valid).length,
  });
}

async function legacyCounts(db: Database): Promise<{ mappedRows: number; legacyRows: number }> {
  const { byKey } = await optionCandidates(db);
  let mappedRows = 0;
  let legacyRows = 0;
  for (const [key, count] of await distinctProductValues(db)) {
    if (byKey.has(key)) mappedRows += count;
    else legacyRows += count;
  }
  return { mappedRows, legacyRows };
}

/**
 * 应用存量映射（admin）：单事务，逐项按用户显式选择执行。
 * - 只改 master_products 四列（不含软删/条码目录规格行），不写库存/流水/单据；
 * - 不自动合并、不静默丢弃：未提交的值保持不动；
 * - 可重跑：create 遇同名启用项按已有项映射，UPDATE 命中 0 行时计数为 0；
 * - 写 1 条汇总审计（映射清单 + before/after 计数）。
 */
export async function applyLegacyOptionMapping(
  db: Database,
  input: unknown,
  actor: Actor,
): Promise<MasterOptionLegacyApply> {
  await requireMasterConfigReady(db);
  const plan = masterOptionLegacyPlanSchema.parse(input);
  const items = await resolveActions(db, plan.actions);
  const invalid = items.filter((item) => !item.valid);
  if (invalid.length)
    throw new AppError(
      'MASTER_OPTION_INVALID',
      `映射方案中有 ${invalid.length} 项无效：${invalid[0]!.message ?? '请检查'}`,
      422,
      { items: invalid },
    );
  try {
    return await db.transaction(async (tx) => {
      // 事务内重新解析，避免预览后字典/商品被并发改动导致越权映射。
      const locked = await resolveActions(tx, plan.actions);
      const lockedInvalid = locked.filter((item) => !item.valid);
      if (lockedInvalid.length)
        throw new AppError(
          'MASTER_OPTION_INVALID',
          `映射方案已失效：${lockedInvalid[0]!.message ?? '请重新预览'}`,
          422,
          { items: lockedInvalid },
        );
      const before = await legacyCounts(tx);
      let createdOptions = 0;
      // mappedRows = 本方案覆盖的行数（含「新建项并映射」沿用原值的行）；
      // 重跑同一方案覆盖行数不变、无新增字典项，数据幂等。
      const mappedRows = locked
        .filter((item) => item.action !== 'keep')
        .reduce((sum, item) => sum + item.affectedRows, 0);
      let keptRows = 0;
      for (const item of locked) {
        if (item.action === 'keep') {
          keptRows += item.affectedRows;
          continue;
        }
        const targetName = item.targetName!;
        if (item.action === 'create') {
          const existing = await tx.get('SELECT id FROM master_options WHERE type=? AND name=?', [item.type, targetName]);
          if (!existing) {
            await tx.run(
              `INSERT INTO master_options(id,type,name,display_order,active,memo,created_at,updated_at)
               VALUES(?,?,?,?,1,?,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3))`,
              [
                randomUUID(),
                item.type,
                targetName,
                Number((await tx.get('SELECT COALESCE(MAX(display_order),0) AS n FROM master_options WHERE type=?', [item.type]))?.n ?? 0) + 10,
                null,
              ],
            );
            createdOptions += 1;
          }
        }
        const column = masterOptionProductColumns[item.type];
        await tx.run(
          `UPDATE master_products SET ${column}=? WHERE ${column}=? AND source_del_flag=0 AND source_kind<>'sku-spec'`,
          [targetName, item.value],
        );
      }
      const after = await legacyCounts(tx);
      const stamp = await tx.get('SELECT UTC_TIMESTAMP(3) AS at');
      const result = masterOptionLegacyApplySchema.parse({
        appliedRows: mappedRows,
        createdOptions,
        mappedRows,
        keptRows,
        before,
        after,
        appliedAt: isoDate(stamp?.at),
      });
      await audit(tx, actor, {
        action: 'master.options.legacy-map',
        targetId: 'master_options',
        before,
        after: {
          ...after,
          createdOptions,
          appliedRows: mappedRows,
          mappedRows,
          keptRows,
          mappings: locked.map((item) => ({
            type: item.type,
            value: item.value,
            action: item.action,
            targetName: item.targetName,
          })),
        },
      });
      return result;
    });
  } catch (error) {
    if (typeof error === 'object' && error !== null && 'code' in error && error.code === 'ER_DUP_ENTRY')
      throw new AppError('MASTER_OPTION_EXISTS', '同类型下该名称已存在，请重新预览后映射', 422);
    throw error;
  }
}
