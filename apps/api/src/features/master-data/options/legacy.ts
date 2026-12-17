import { createHash, randomUUID } from 'node:crypto';
import {
  MASTER_OPTION_LEGACY_ACTION_MAX,
  masterOptionLegacyApplySchema,
  masterOptionLegacyPlanSchema,
  masterOptionLegacyPreviewRequestSchema,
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
  /** 提交时的原始动作字段（规范化计划的一部分，参与指纹；不进入预览响应项）。 */
  optionId: string | null;
  newName: string | null;
  memo: string | null;
  targetName: string | null;
  /** 目标字典项当前存在/启用状态：map 为目标项；create 为同类型同名项（含停用）；不存在为 null。 */
  targetOptionId: string | null;
  targetOptionActive: boolean | null;
  /** 有效 create 且目标同名项当前不存在（会计入 newOptionCount）。 */
  createsNewOption: boolean;
  affectedRows: number;
  /** 命中该 (type,value) 的商品标识（id 优先、无 id 时退回 code），已排序；仅内部计数/指纹用。 */
  productIds: string[];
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

/**
 * P23-02（K2）：按本次动作涉及的 (type,value) 取命中的商品标识（只读、同一事务/快照内）。
 * 商品以主键 id 去重（历史无 id 行退回 code）；same-row 多列分别命中各自的 action。
 */
async function productIdsByValue(
  db: Database,
  actions: readonly Pick<MasterOptionLegacyAction, 'type' | 'value'>[],
): Promise<Map<string, string[]>> {
  const valuesByType = new Map<MasterOptionType, Set<string>>();
  for (const action of actions) {
    const set = valuesByType.get(action.type) ?? new Set<string>();
    set.add(action.value);
    valuesByType.set(action.type, set);
  }
  const idsByKey = new Map<string, Set<string>>();
  for (const [type, values] of valuesByType) {
    const column = masterOptionProductColumns[type];
    const list = [...values];
    if (!list.length) continue;
    const rows = await db.all(
      `SELECT id,code,${column} AS value FROM master_products
       WHERE source_del_flag=0 AND source_kind<>'sku-spec' AND ${column} IN (${list.map(() => '?').join(',')})`,
      list,
    );
    for (const row of rows) {
      const key = optionKey(type, String(row.value));
      const productId = String(row.id ?? row.code ?? '');
      const ids = idsByKey.get(key) ?? new Set<string>();
      ids.add(productId);
      idsByKey.set(key, ids);
    }
  }
  const sorted = new Map<string, string[]>();
  for (const [key, ids] of idsByKey) sorted.set(key, [...ids].sort());
  return sorted;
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
): Promise<{ generatedAt: string; items: MasterOptionLegacyValue[]; totalRows: number; totalItems: number }> {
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
      // P23-12：distinct 项数（总使用行数见 totalRows），前端在 1,000 动作上限前提示。
      totalItems: items.length,
    };
  });
}

async function resolveActions(db: Database, actions: MasterOptionLegacyAction[]): Promise<ResolvedAction[]> {
  const idsByKey = await productIdsByValue(db, actions);
  const { byKey, byId } = await optionCandidates(db);
  const seen = new Set<string>();
  return actions.map((action) => {
    const key = optionKey(action.type, action.value);
    const productIds = idsByKey.get(key) ?? [];
    const resolved: ResolvedAction = {
      type: action.type,
      value: action.value,
      action: action.action,
      optionId: action.optionId ?? null,
      newName: action.newName ?? null,
      memo: action.memo ?? null,
      targetName: null,
      targetOptionId: null,
      targetOptionActive: null,
      createsNewOption: false,
      affectedRows: productIds.length,
      productIds,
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
      resolved.targetOptionId = option.id;
      resolved.targetOptionActive = option.active;
      if (!option.active) return fail('目标字典项已停用，请先在字典页启用或改为新建');
      resolved.targetName = option.name;
      return resolved;
    }
    if (action.action === 'create') {
      if (action.optionId) return fail('新建项并映射时不能同时指定已有字典项');
      const name = action.newName ?? action.value;
      const existing = byKey.get(optionKey(action.type, name));
      resolved.targetName = name;
      if (existing) {
        resolved.targetOptionId = existing.id;
        resolved.targetOptionActive = existing.active;
      } else {
        resolved.createsNewOption = true;
      }
      if (existing && !existing.active) return fail(`同类型下已存在停用字典项「${name}」，请先启用或改用映射`);
      // 已存在启用项时按已有项映射：可安全重跑，不重复建项。
      if (existing) resolved.message = `同类型下已有启用字典项「${name}」，将按已有项映射`;
      return resolved;
    }
    if (action.optionId || action.newName) return fail('保留历史值时不能指定字典项或新名称');
    return resolved;
  });
}

/**
 * P23-02（K2）：预计新建项数 = 有效 create 动作中，(type,targetName) 去重后仍不存在于 master_options
 * 的项数。边界：目标同名项已存在（启用）按已有项映射不计入；同名项已停用的 create 已被判无效不计入；
 * 同一 (type,targetName) 被多个历史值 create 只计 1；无效动作一律不计入。
 */
function countNewOptions(items: readonly ResolvedAction[]): number {
  const keys = new Set<string>();
  for (const item of items) {
    if (!item.valid || item.action !== 'create' || !item.createsNewOption || item.targetName === null) continue;
    keys.add(optionKey(item.type, item.targetName));
  }
  return keys.size;
}

/** 有效非保留动作命中的商品去重数（不含 keep / 无效动作）。 */
function affectedProductCount(items: readonly ResolvedAction[]): number {
  const ids = new Set<string>();
  for (const item of items) {
    if (!item.valid || item.action === 'keep') continue;
    for (const id of item.productIds) ids.add(id);
  }
  return ids.size;
}

/**
 * P23-02（K2）：planFingerprint 输入（v1，JSON 原文后 sha256 hex）：
 * - version: 1；
 * - newOptionCount（预计新建项数；并发新增/停用同名项会改变它）；
 * - items（按提交顺序）：
 *   - 规范化计划字段：type、value、action、optionId、newName、memo、targetName；
 *   - 目标项当前存在/启用状态：targetOptionId、targetOptionActive、createsNewOption；
 *   - valid；仅对“有效且非保留”的动作附 affectedRows 与排序后的 productIds（命中该值的商品标识）。
 * 不含 keep 的使用行数/商品集合（keep 不写入、不影响结果）与 message 文案（文案变化不影响结果）。
 * 因此：动作/目标/目标项存在或启用状态改变、命中商品集合或行数改变、预计新建项数改变 → 指纹改变；
 * 同方案重跑（状态未变）指纹稳定。apply 服务端始终按当前状态重算，禁止沿用旧确认。
 */
function planFingerprint(items: readonly ResolvedAction[], newOptionCount: number): string {
  const payload = {
    version: 1,
    newOptionCount,
    items: items.map((item) => {
      const effective = item.valid && item.action !== 'keep';
      return {
        type: item.type,
        value: item.value,
        action: item.action,
        optionId: item.optionId,
        newName: item.newName,
        memo: item.memo,
        targetName: item.targetName,
        targetOptionId: item.targetOptionId,
        targetOptionActive: item.targetOptionActive,
        createsNewOption: item.createsNewOption,
        valid: item.valid,
        affectedRows: effective ? item.affectedRows : 0,
        productIds: effective ? item.productIds : [],
      };
    }),
  };
  return createHash('sha256').update(JSON.stringify(payload)).digest('hex');
}

/** P23-12：超过 1,000 动作在 schema 解析前给出明确 422（不再落成通用 VALIDATION_ERROR / ZodError）。 */
function assertActionLimit(input: unknown): unknown {
  if (typeof input !== 'object' || input === null || !('actions' in input)) return input;
  const actions = (input as { actions?: unknown }).actions;
  if (Array.isArray(actions) && actions.length > MASTER_OPTION_LEGACY_ACTION_MAX)
    throw new AppError(
      'MASTER_OPTION_PLAN_TOO_LARGE',
      `存量映射一次最多处理 ${MASTER_OPTION_LEGACY_ACTION_MAX} 项（本次 ${actions.length} 项），请缩减后分批核对应用；不自动分批写入`,
      422,
      { limit: MASTER_OPTION_LEGACY_ACTION_MAX, totalItems: actions.length },
    );
  return input;
}

function previewItem(item: ResolvedAction) {
  return {
    type: item.type,
    value: item.value,
    action: item.action,
    targetName: item.targetName,
    affectedRows: item.affectedRows,
    valid: item.valid,
    ...(item.message === undefined ? {} : { message: item.message }),
  };
}

/** 预览影响行数：只读，不建项、不改商品。 */
export async function previewLegacyOptionMapping(db: Database, input: unknown) {
  await requireMasterConfigReady(db);
  // T8 F-04：预览请求只接受 actions（expectedFingerprint 仅对 apply 有意义，不在预览请求 schema 中）。
  const plan = masterOptionLegacyPreviewRequestSchema.parse(assertActionLimit(input));
  const items = await resolveActions(db, plan.actions);
  const newOptionCount = countNewOptions(items);
  return masterOptionLegacyPreviewSchema.parse({
    items: items.map(previewItem),
    totalAffected: items.filter((item) => item.valid && item.action !== 'keep').reduce((sum, item) => sum + item.affectedRows, 0),
    invalid: items.filter((item) => !item.valid).length,
    affectedProductCount: affectedProductCount(items),
    newOptionCount,
    planFingerprint: planFingerprint(items, newOptionCount),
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
 * - P23-02（K2）：请求可带 expectedFingerprint；事务内重算不一致 → 409 MASTER_OPTION_PLAN_CHANGED
 *   （零写入，要求重新预览）。缺失时保持旧行为（仍按当前状态重校验、禁止无效方案）。
 * - 写 1 条汇总审计（映射清单 + before/after 计数 + 去重商品数）。
 */
export async function applyLegacyOptionMapping(
  db: Database,
  input: unknown,
  actor: Actor,
): Promise<MasterOptionLegacyApply> {
  await requireMasterConfigReady(db);
  const plan = masterOptionLegacyPlanSchema.parse(assertActionLimit(input));
  const items = await resolveActions(db, plan.actions);
  const invalid = items.filter((item) => !item.valid);
  // 无 expectedFingerprint 时保持既有行为：方案无效直接 422（零写入）。
  // 提供 expectedFingerprint 时，先按当前状态重算指纹：不一致 → 409（即使当前方案已因目标停用等失效），
  // 即“预览后改选/目标停用/影响集合变化”统一要求重新预览；指纹一致但方案无效才 422。
  if (invalid.length && plan.expectedFingerprint === undefined)
    throw new AppError(
      'MASTER_OPTION_INVALID',
      `映射方案中有 ${invalid.length} 项无效：${invalid[0]!.message ?? '请检查'}`,
      422,
      { items: invalid.map(previewItem) },
    );
  try {
    return await db.transaction(async (tx) => {
      // 事务内重新解析，避免预览后字典/商品被并发改动导致越权映射。
      const locked = await resolveActions(tx, plan.actions);
      const lockedNewOptionCount = countNewOptions(locked);
      // 提供指纹时必须是本次事务内按当前状态重算的结果；不一致 409 且零写入。
      if (plan.expectedFingerprint !== undefined) {
        const currentFingerprint = planFingerprint(locked, lockedNewOptionCount);
        if (currentFingerprint !== plan.expectedFingerprint)
          throw new AppError(
            'MASTER_OPTION_PLAN_CHANGED',
            '映射方案或影响范围已变化，请重新预览后再应用',
            409,
            { expectedFingerprint: plan.expectedFingerprint },
          );
      }
      const lockedInvalid = locked.filter((item) => !item.valid);
      if (lockedInvalid.length)
        throw new AppError(
          'MASTER_OPTION_INVALID',
          `映射方案已失效：${lockedInvalid[0]!.message ?? '请重新预览'}`,
          422,
          { items: lockedInvalid.map(previewItem) },
        );
      const before = await legacyCounts(tx);
      let createdOptions = 0;
      // mappedRows = 本方案覆盖的行数（含「新建项并映射」沿用原值的行）；
      // 重跑同一方案覆盖行数不变、无新增字典项，数据幂等。
      const mappedRows = locked
        .filter((item) => item.action !== 'keep')
        .reduce((sum, item) => sum + item.affectedRows, 0);
      const productCount = affectedProductCount(locked);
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
        affectedProductCount: productCount,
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
          affectedProductCount: productCount,
          newOptionCount: lockedNewOptionCount,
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
