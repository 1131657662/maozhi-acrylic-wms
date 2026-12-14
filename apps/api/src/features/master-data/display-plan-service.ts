import { createHash, randomUUID } from 'node:crypto';
import {
  STOCK_DISPLAY_FIELD_KEYS,
  canonicalCapabilityJson,
  defaultStockDisplayPlan,
  productFieldDefaults,
  productFieldLabels,
  stockDisplayPlanConfigSchema,
  stockDisplayPlanCopy,
  stockDisplayPlanQuerySchema,
  stockDisplayPlanResponseSchema,
  stockDisplayPlanSaveInputSchema,
  stockDisplayPlanSaveResultSchema,
  stockDisplayPlanChangeSections,
  type OwnerCapabilityEffectiveField,
  type StockDisplayPlanCatalogItem,
  type StockDisplayPlanConfig,
  type StockDisplayPlanQuery,
  type StockDisplayPlanResponse,
  type StockDisplayPlanSaveResult,
} from '@wms/contracts';
import type { Database } from '../../db/mysql.ts';
import { isoDate } from '../../db/dates.ts';
import { AppError } from '../../shared/errors.ts';
import { audit, type Actor } from '../../shared/audit.ts';
import { replayCommand, saveCommand } from '../../shared/idempotency.ts';
import { effectiveOwnerCapability, productCustomDefinitions } from '../owner-capability/service.ts';
import { displayPlanReady, readGeneralDisplayPlan } from './display-plan-store.ts';

/**
 * P19 通用显示方案 + 货主覆盖/继承（`P19_SPEC` §4.3/§5.4/§5.5）：
 * - GET `/stock/display-plan`：登录可读；通用方案（当前生效或系统默认）+ 版本/revision + 可选货主有效方案；
 * - PUT `/stock/display-plan`：仅管理员；baseRevision CAS + 幂等键；与当前版本相同 422、过期 409；
 * - 方案只选择在已允许（全局 AND 货主）字段里显示哪些；无权限/不存在字段不得进入方案可选集合；
 * - 不持久化仓管员临时调整（前端会话处理），不新增角色/权限点，不写死货主名/型号。
 */
const PLAN_MAX_BYTES = 16 * 1024;

/** P19 定稿显示字段中文名（与库存查询/客户图/并排核对文案一致；不改 owner capability 既有字段标签）。 */
const DISPLAY_FIELD_LABELS: Record<string, string> = {
  externalCode: '业务编码',
  categoryCode: '品类',
  packageType: '包装',
  packageColor: '包装颜色',
  strapColor: '打包带颜色',
  unit: '单位',
};

function builtinDisplayKey(key: string): boolean {
  return (STOCK_DISPLAY_FIELD_KEYS as readonly string[]).includes(key);
}

function catalogItem(
  field: Pick<
    OwnerCapabilityEffectiveField,
    'fieldKey' | 'label' | 'builtin' | 'dataType' | 'unit' | 'visible' | 'searchable' | 'exportable'
  >,
): StockDisplayPlanCatalogItem {
  return {
    fieldKey: field.fieldKey,
    label: field.builtin ? (DISPLAY_FIELD_LABELS[field.fieldKey] ?? field.label) : field.label,
    builtin: field.builtin,
    dataType: field.dataType,
    unit: field.unit,
    visible: field.visible,
    searchable: field.searchable,
    exportable: field.exportable,
    availableForView: field.visible,
    availableForShare: field.visible && field.exportable,
  };
}

/** 全局可用字段目录（仅允许字段；隐藏/禁用/内部键不出现）。 */
async function globalFieldCatalog(db: Database): Promise<StockDisplayPlanCatalogItem[]> {
  const items: { sort: number; item: StockDisplayPlanCatalogItem }[] = [];
  for (const field of productFieldDefaults) {
    if (!builtinDisplayKey(field.fieldKey)) continue;
    items.push({
      sort: field.sortOrder,
      item: catalogItem({
        fieldKey: field.fieldKey,
        label: productFieldLabels[field.fieldKey],
        builtin: true,
        dataType: null,
        unit: null,
        visible: field.visible,
        searchable: field.searchable,
        exportable: field.exportable,
      }),
    });
  }
  const definitions = await productCustomDefinitions(db);
  for (const definition of definitions) {
    if (!definition.active) continue;
    items.push({
      sort: definition.sortOrder,
      item: catalogItem({
        fieldKey: `cf:${definition.fieldKey}`,
        label: definition.label,
        builtin: false,
        dataType: definition.dataType,
        unit: definition.unit,
        visible: true,
        searchable: definition.searchable,
        exportable: definition.exportable,
      }),
    });
  }
  return items.sort((left, right) => left.sort - right.sort).map((entry) => entry.item);
}

/** 货主有效字段目录：只包含该货主可见（可用于库存/对比）的允许字段；客户图可再用 exportable 收紧。 */
function ownerFieldCatalog(fields: OwnerCapabilityEffectiveField[]): StockDisplayPlanCatalogItem[] {
  return fields
    .filter(
      (field) =>
        (builtinDisplayKey(field.fieldKey) || field.fieldKey.startsWith('cf:')) && field.visible,
    )
    .sort((left, right) => left.sortOrder - right.sortOrder)
    .map(catalogItem);
}

/** 通用方案保存校验：字段必须存在/启用；客户图字段必须全局可导出。 */
async function assertGlobalDisplayFields(db: Database, config: StockDisplayPlanConfig): Promise<void> {
  const definitions = new Map(
    (await productCustomDefinitions(db)).map((definition) => [customFieldKey(definition.fieldKey), definition]),
  );
  const issues: string[] = [];
  const check = (key: string, list: 'viewFields' | 'shareFields') => {
    if (builtinDisplayKey(key)) return;
    const definition = definitions.get(key);
    if (!definition || !definition.active) {
      issues.push(`${list}: ${stockDisplayPlanCopy.fieldUnknown}（${key}）`);
      return;
    }
    if (list === 'shareFields' && !definition.exportable)
      issues.push(`${list}: ${stockDisplayPlanCopy.fieldNotExportable}（${definition.label}）`);
  };
  for (const key of config.viewFields) check(key, 'viewFields');
  for (const key of config.shareFields) check(key, 'shareFields');
  if (issues.length) throw new AppError('DISPLAY_PLAN_INVALID', issues[0]!, 422, { issues });
}
function customFieldKey(fieldKey: string): string {
  return `cf:${fieldKey}`;
}

function parseStoredConfig(value: unknown): StockDisplayPlanConfig | null {
  let raw: unknown = value;
  if (typeof raw === 'string') {
    try {
      raw = JSON.parse(raw);
    } catch {
      return null;
    }
  } else if (Buffer.isBuffer(raw)) {
    try {
      raw = JSON.parse(raw.toString('utf8'));
    } catch {
      return null;
    }
  }
  const parsed = stockDisplayPlanConfigSchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

export async function getStockDisplayPlan(
  db: Database,
  input: StockDisplayPlanQuery,
): Promise<StockDisplayPlanResponse> {
  const query = stockDisplayPlanQuerySchema.parse(input);
  const general = await readGeneralDisplayPlan(db);
  let ownerEffective: StockDisplayPlanResponse['ownerEffective'] = null;
  let fieldCatalog: StockDisplayPlanCatalogItem[];
  if (query.ownerCode) {
    const effective = await effectiveOwnerCapability(db, query.ownerCode);
    fieldCatalog = ownerFieldCatalog(effective.fields);
    ownerEffective = {
      ownerCode: effective.ownerCode,
      capabilityConfigured: effective.configured,
      inherit: effective.display.inherit,
      source: effective.display.source,
      viewFields: effective.display.viewFields,
      shareFields: effective.display.shareFields,
      groupMode: effective.display.groupMode,
      stockBasis: effective.display.stockBasis,
      imageSplit: effective.display.imageSplit,
      droppedFields: effective.display.droppedFields,
    };
  } else {
    fieldCatalog = await globalFieldCatalog(db);
  }
  return stockDisplayPlanResponseSchema.parse({
    schemaVersion: 1,
    ownerCode: query.ownerCode ?? null,
    configured: general.configured,
    ...general.config,
    versionNo: general.versionNo,
    revision: general.revision,
    updatedAt: general.updatedAt,
    updatedBy: general.updatedBy,
    fieldCatalog,
    ownerEffective,
  });
}

export interface DisplayPlanSaveCommand {
  input: unknown;
  key: string;
  actor: Actor;
}

/**
 * 保存通用显示方案（仅管理员，路由层校验角色并返回 DISPLAY_PLAN_FORBIDDEN 403）：
 * 新版本不可变、历史保留、head CAS（baseRevision）+ 幂等键 + 审计 stock.display_plan.save。
 */
export async function saveStockDisplayPlan(
  db: Database,
  command: DisplayPlanSaveCommand,
): Promise<StockDisplayPlanSaveResult> {
  const parsedInput = stockDisplayPlanSaveInputSchema.safeParse(command.input);
  if (!parsedInput.success)
    throw new AppError('DISPLAY_PLAN_INVALID', stockDisplayPlanCopy.invalid, 422, {
      issues: parsedInput.error.issues.map((issue) => ({
        path: issue.path.map((entry) => String(entry)).join('.'),
        reason: issue.message,
      })),
    });
  const input = parsedInput.data;
  const config = input.config;
  const canonical = canonicalCapabilityJson(config);
  if (Buffer.byteLength(canonical, 'utf8') > PLAN_MAX_BYTES)
    throw new AppError('DISPLAY_PLAN_INVALID', stockDisplayPlanCopy.sizeExceeded, 422);
  await assertGlobalDisplayFields(db, config);
  if (!(await displayPlanReady(db)))
    throw new AppError('SCHEMA_NOT_MIGRATED', stockDisplayPlanCopy.schemaNotMigrated, 409);
  const sha256 = createHash('sha256').update(canonical, 'utf8').digest('hex');
  const note = input.note ?? null;
  return db.transaction(async (tx) => {
    const head = await tx.get('SELECT active_version_id,revision FROM stock_display_plan_heads WHERE id=1 FOR UPDATE');
    const activeVersionId = head ? String(head.active_version_id) : null;
    const replay = await replayCommand(
      tx,
      'stock.display_plan.save',
      command.key,
      { sha256, baseRevision: input.baseRevision, note },
      command.actor,
      stockDisplayPlanSaveResultSchema,
    );
    if (replay) return replay;
    let current: { id: string; versionNo: number; sha256: string; config: StockDisplayPlanConfig } | null = null;
    if (head && activeVersionId) {
      const row = await tx.get(
        'SELECT id,version_no,config_json,config_sha256 FROM stock_display_plan_versions WHERE id=?',
        [activeVersionId],
      );
      if (row) {
        const stored = parseStoredConfig(row.config_json) ?? defaultStockDisplayPlan();
        current = {
          id: String(row.id),
          versionNo: Number(row.version_no),
          sha256: String(row.config_sha256),
          config: stored,
        };
      }
    }
    if (current && current.sha256 === sha256)
      throw new AppError('DISPLAY_PLAN_UNCHANGED', stockDisplayPlanCopy.unchanged, 422);
    const expectedRevision = head ? Number(head.revision) : 0;
    if (input.baseRevision !== expectedRevision)
      throw new AppError('DISPLAY_PLAN_BASE_CHANGED', stockDisplayPlanCopy.baseChanged, 409);
    const versionNo =
      Number((await tx.get('SELECT COALESCE(MAX(version_no),0) AS n FROM stock_display_plan_versions'))?.n ?? 0) + 1;
    const versionId = randomUUID();
    await tx.run(
      `INSERT INTO stock_display_plan_versions(id,version_no,config_json,config_sha256,note,created_by,created_at)
       VALUES(?,?,?,?,?,?,UTC_TIMESTAMP(3))`,
      [versionId, versionNo, canonical, sha256, note, command.actor.username],
    );
    if (head && activeVersionId)
      await tx.run('UPDATE stock_display_plan_versions SET superseded_at=UTC_TIMESTAMP(3) WHERE id=?', [
        activeVersionId,
      ]);
    const revision = expectedRevision + 1;
    await tx.run(
      `INSERT INTO stock_display_plan_heads(id,active_version_id,revision,updated_at)
       VALUES(1,?,?,UTC_TIMESTAMP(3))
       ON DUPLICATE KEY UPDATE active_version_id=VALUES(active_version_id),revision=VALUES(revision),updated_at=VALUES(updated_at)`,
      [versionId, revision],
    );
    const beforeConfig = current?.config ?? null;
    const changedSections = stockDisplayPlanChangeSections.filter(
      (section) =>
        !beforeConfig || JSON.stringify(beforeConfig[section]) !== JSON.stringify(config[section]),
    );
    const created = await tx.get(
      'SELECT created_at,created_by FROM stock_display_plan_versions WHERE id=?',
      [versionId],
    );
    const result = stockDisplayPlanSaveResultSchema.parse({
      schemaVersion: 1,
      ...config,
      versionId,
      versionNo,
      revision,
      updatedAt: isoDate(created?.created_at),
      updatedBy: String(created?.created_by ?? command.actor.username),
      configSha256: sha256,
      changedSections,
    });
    await audit(tx, command.actor, {
      action: 'stock.display_plan.save',
      targetId: 'stock-display-plan',
      before: current
        ? { versionId: current.id, versionNo: current.versionNo, sha256: current.sha256, revision: expectedRevision }
        : { versionId: null, versionNo: null, sha256: null, revision: 0 },
      after: {
        versionId,
        versionNo,
        sha256,
        changedSections,
        note,
        revision,
        viewFields: config.viewFields,
        shareFields: config.shareFields,
        groupMode: config.groupMode,
        stockBasis: config.stockBasis,
        imageSplit: config.imageSplit,
      },
    });
    await saveCommand(
      tx,
      'stock.display_plan.save',
      command.key,
      { sha256, baseRevision: input.baseRevision, note },
      command.actor,
      result,
    );
    return result;
  });
}
