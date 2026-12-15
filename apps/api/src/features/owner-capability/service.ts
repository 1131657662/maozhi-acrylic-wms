import { createHash, randomUUID } from 'node:crypto';
import type {
  LineMeasureMode,
  OwnerCapabilityConfig,
  OwnerCapabilityEffective,
  OwnerCapabilityEffectiveField,
  OwnerCapabilityIssue,
  OwnerCapabilitySaveInput,
  OwnerCapabilityVersion,
  ProductBuiltinFieldKey,
} from '@wms/contracts';
import {
  canonicalCapabilityJson,
  defaultOwnerCatalogConfig,
  ownerCapabilityConfigSchema,
  ownerCapabilityCopy,
  ownerCapabilitySaveInputSchema,
  ownerCapabilitySaveResultSchema,
  ownerCapabilityVersionSchema,
  ownerCapabilityOverviewSchema,
  ownerCapabilityVersionPageSchema,
  ownerCapabilityEffectiveSchema,
  parseOwnerCapabilityConfig,
  productFieldDefaults,
  productFieldLabels,
  productIdentityFieldKeys,
  productStructuredSearchFieldKeys,
} from '@wms/contracts';
import type { Database, Row } from '../../db/mysql.ts';
import { AppError } from '../../shared/errors.ts';
import { audit, type Actor } from '../../shared/audit.ts';
import { replayCommand, saveCommand } from '../../shared/idempotency.ts';
import { isoDate } from '../../db/dates.ts';
import { p53CapabilityReady } from '../../db/schema-support.ts';
import { readGeneralDisplayPlan } from '../master-data/display-plan-store.ts';

/**
 * P5-3 货主能力档案：保存即生效、版本不可变、新单绑定建单版本（`P5_3_DESIGN` §3）。
 * 只改配置结构，不触碰库存键/桶键/流水/报表口径。
 */
export async function assertCapabilityReady(db: Database): Promise<void> {
  if (!(await p53CapabilityReady(db)))
    throw new AppError('SCHEMA_NOT_MIGRATED', ownerCapabilityCopy.schemaNotMigrated, 409);
}

export interface ProductCustomDefinition {
  fieldKey: string;
  label: string;
  dataType: 'text' | 'number' | 'date' | 'select' | 'boolean';
  unit: string | null;
  decimalPlaces: number | null;
  options: string[];
  required: boolean;
  searchable: boolean;
  exportable: boolean;
  sortOrder: number;
  active: boolean;
}

function parseOptions(value: unknown): string[] {
  if (Array.isArray(value)) return value.map((item) => String(item));
  if (typeof value !== 'string') return [];
  try {
    const parsed: unknown = JSON.parse(value);
    return Array.isArray(parsed) ? parsed.map((item) => String(item)) : [];
  } catch {
    return [];
  }
}

export async function productCustomDefinitions(db: Database): Promise<ProductCustomDefinition[]> {
  const rows = await db.all(
    `SELECT field_key,label,data_type,unit,decimal_places,options_json,\`required\`,searchable,exportable,sort_order,active
    FROM custom_field_defs WHERE object_type='product' ORDER BY sort_order,label,id`,
  );
  return rows.map((row) => ({
    fieldKey: String(row.field_key),
    label: String(row.label),
    dataType: row.data_type as ProductCustomDefinition['dataType'],
    unit: row.unit === null || row.unit === undefined ? null : String(row.unit),
    decimalPlaces: row.decimal_places === null || row.decimal_places === undefined ? null : Number(row.decimal_places),
    options: parseOptions(row.options_json),
    required: Number(row.required) === 1,
    searchable: Number(row.searchable) === 1,
    exportable: Number(row.exportable) === 1,
    sortOrder: Number(row.sort_order),
    active: Number(row.active) === 1,
  }));
}

export interface OwnerPreferences {
  ownerCode: string;
  ownerName: string;
  active: boolean;
  preferredMeasureMode: LineMeasureMode | null;
  preferredPickMode: 'scan' | 'manual' | null;
}
export async function loadOwnerPreferences(db: Database, ownerCode: string): Promise<OwnerPreferences | null> {
  const row = await db.get(
    `SELECT code,name,active,preferred_measure_mode,preferred_pick_mode FROM master_owners
    WHERE code=? AND source_del_flag=0`,
    [ownerCode],
  );
  if (!row) return null;
  return {
    ownerCode: String(row.code),
    ownerName: String(row.name),
    active: Number(row.active) === 1,
    preferredMeasureMode:
      row.preferred_measure_mode === null || row.preferred_measure_mode === undefined
        ? null
        : (String(row.preferred_measure_mode) as LineMeasureMode),
    preferredPickMode:
      row.preferred_pick_mode === null || row.preferred_pick_mode === undefined
        ? null
        : (String(row.preferred_pick_mode) as 'scan' | 'manual'),
  };
}
async function requireOwner(db: Database, ownerCode: string, forWrite: boolean): Promise<OwnerPreferences> {
  const owner = await loadOwnerPreferences(db, ownerCode);
  if (!owner) throw new AppError('OWNER_NOT_FOUND', ownerCapabilityCopy.ownerNotFound, 404);
  if (forWrite && !owner.active) throw new AppError('OWNER_INACTIVE', ownerCapabilityCopy.ownerInactive, 422);
  return owner;
}

function configFromRow(row: Row): OwnerCapabilityConfig {
  const raw = row.config_json;
  const parsed: unknown =
    typeof raw === 'string' ? JSON.parse(raw) : Buffer.isBuffer(raw) ? JSON.parse(raw.toString('utf8')) : raw;
  return ownerCapabilityConfigSchema.parse(parsed);
}
function versionFromRow(row: Row, activeId: string | null): OwnerCapabilityVersion {
  return ownerCapabilityVersionSchema.parse({
    id: row.id,
    ownerCode: row.owner_code,
    versionNo: Number(row.version_no),
    config: configFromRow(row),
    configSha256: row.config_sha256,
    note: row.note === null || row.note === undefined ? null : String(row.note),
    createdBy: row.created_by,
    createdAt: isoDate(row.created_at),
    supersededAt: row.superseded_at == null ? null : isoDate(row.superseded_at),
    active: activeId !== null && String(row.id) === activeId,
  });
}
interface ActiveCapability {
  owner: OwnerPreferences;
  head: { versionId: string; revision: number } | null;
  current: OwnerCapabilityVersion | null;
}
async function loadActive(db: Database, ownerCode: string, forUpdate = false): Promise<ActiveCapability> {
  const owner = await requireOwner(db, ownerCode, false);
  const suffix = forUpdate ? ' FOR UPDATE' : '';
  const head = await db.get(`SELECT active_version_id,revision FROM owner_capability_heads WHERE owner_code=?${suffix}`, [
    ownerCode,
  ]);
  const activeId = head ? String(head.active_version_id) : null;
  const current = activeId
    ? await db.get('SELECT * FROM owner_capability_versions WHERE id=?', [activeId])
    : undefined;
  return {
    owner,
    head: head ? { versionId: activeId!, revision: Number(head.revision) } : null,
    current: current ? versionFromRow(current, activeId) : null,
  };
}

export async function ownerCapabilityOverview(db: Database, ownerCode: string) {
  await assertCapabilityReady(db);
  await requireOwner(db, ownerCode, false);
  return db.readSnapshot(async (tx) => {
    const active = await loadActive(tx, ownerCode);
    const count = await tx.get('SELECT COUNT(*) AS n FROM owner_capability_versions WHERE owner_code=?', [ownerCode]);
    return ownerCapabilityOverviewSchema.parse({
      ownerCode,
      configured: active.current !== null,
      current: active.current,
      revision: active.head?.revision ?? 0,
      historyCount: Number(count?.n ?? 0),
    });
  });
}

export async function ownerCapabilityHistory(db: Database, ownerCode: string, page: number, pageSize: number) {
  await assertCapabilityReady(db);
  await requireOwner(db, ownerCode, false);
  return db.readSnapshot(async (tx) => {
    const total = Number(
      (await tx.get('SELECT COUNT(*) AS n FROM owner_capability_versions WHERE owner_code=?', [ownerCode]))?.n ?? 0,
    );
    const head = await tx.get('SELECT active_version_id FROM owner_capability_heads WHERE owner_code=?', [ownerCode]);
    const activeId = head ? String(head.active_version_id) : null;
    const rows = await tx.all(
      `SELECT * FROM owner_capability_versions WHERE owner_code=? ORDER BY version_no DESC LIMIT ? OFFSET ?`,
      [ownerCode, pageSize, (page - 1) * pageSize],
    );
    return ownerCapabilityVersionPageSchema.parse({
      items: rows.map((row) => versionFromRow(row, activeId)),
      total,
      page,
      pageSize,
    });
  });
}

export async function readOwnerCapabilityVersion(db: Database, ownerCode: string, versionId: string) {
  await assertCapabilityReady(db);
  await requireOwner(db, ownerCode, false);
  const row = await db.get('SELECT * FROM owner_capability_versions WHERE id=? AND owner_code=?', [
    versionId,
    ownerCode,
  ]);
  if (!row) throw new AppError('CAPABILITY_NOT_FOUND', ownerCapabilityCopy.notFound, 404);
  const head = await db.get('SELECT active_version_id FROM owner_capability_heads WHERE owner_code=?', [ownerCode]);
  return versionFromRow(row, head ? String(head.active_version_id) : null);
}

function normalizeConfig(config: OwnerCapabilityConfig): OwnerCapabilityConfig {
  const fields = config.product.fields.map((field) => {
    if (!productIdentityFieldKeys.includes(field.fieldKey as ProductBuiltinFieldKey)) return field;
    return { ...field, visible: true, required: true, searchable: true, exportable: true };
  });
  const results = config.product.search.resultFields.filter((key) => key !== 'name');
  const searchFields = ['name', ...results];
  return {
    ...config,
    // P19：新保存统一写 schemaVersion 2（读取兼容 v1；历史版本不迁移改写）。
    schemaVersion: 2,
    product: { ...config.product, fields, search: { resultFields: searchFields.slice(0, 6) } },
  };
}

/** 身份字段（name/model）必须可见且必填；在归一化前校验，隐藏/取消必填返回 422。 */
function identityFieldIssues(config: OwnerCapabilityConfig): OwnerCapabilityIssue[] {
  return config.product.fields
    .filter(
      (field) =>
        productIdentityFieldKeys.includes(field.fieldKey as ProductBuiltinFieldKey) &&
        (!field.visible || !field.required),
    )
    .map((field) => ({
      path: `product.fields.${field.fieldKey}`,
      reason: ownerCapabilityCopy.identityMustStayVisible(field.fieldKey === 'name' ? '品名' : '规格'),
    }));
}

/** 语义校验：只收紧不放宽（`P5_3_SPEC` §4.2/§4.4）。返回问题清单，空数组表示可保存。 */
export async function capabilityIssues(
  db: Database,
  ownerCode: string,
  config: OwnerCapabilityConfig,
): Promise<OwnerCapabilityIssue[]> {
  const issues: OwnerCapabilityIssue[] = [];
  const definitions = await productCustomDefinitions(db);
  const byKey = new Map(definitions.map((definition) => [definition.fieldKey, definition]));
  const effective = effectiveFields(config, definitions);
  const effectiveByKey = new Map(effective.map((field) => [field.fieldKey, field]));
  const visibleFields = new Set(effective.filter((field) => field.visible).map((field) => field.fieldKey));
  for (const [index, field] of config.product.fields.entries()) {
    const path = `product.fields.${index}`;
    if ((productFieldDefaults.map((item) => item.fieldKey) as string[]).includes(field.fieldKey)) {
      const base = productFieldDefaults.find((item) => item.fieldKey === field.fieldKey)!;
      if (productIdentityFieldKeys.includes(base.fieldKey as ProductBuiltinFieldKey)) {
        if (!field.visible || !field.required)
          issues.push({ path, reason: ownerCapabilityCopy.identityMustStayVisible(base.fieldKey === 'name' ? '品名' : '规格') });
        continue;
      }
      if (field.required && !base.required && !field.visible)
        issues.push({ path, reason: ownerCapabilityCopy.fieldHiddenRequired(productFieldLabels[base.fieldKey]) });
      if (field.searchable && !productStructuredSearchFieldKeys.includes(base.fieldKey as ProductBuiltinFieldKey))
        issues.push({ path, reason: ownerCapabilityCopy.fieldSearchImmutable(productFieldLabels[base.fieldKey]) });
      continue;
    }
    const key = field.fieldKey.startsWith('cf:') ? field.fieldKey.slice(3) : '';
    const definition = byKey.get(key);
    if (!definition) {
      issues.push({ path, reason: ownerCapabilityCopy.fieldUnknown(field.fieldKey) });
      continue;
    }
    if (!definition.active) {
      issues.push({ path, reason: ownerCapabilityCopy.fieldInactive(definition.label) });
      continue;
    }
    if (definition.required && !field.required)
      issues.push({ path, reason: ownerCapabilityCopy.fieldRequiredImmutable(definition.label) });
    if (!definition.searchable && field.searchable)
      issues.push({ path, reason: ownerCapabilityCopy.fieldSearchImmutable(definition.label) });
    if (!definition.exportable && field.exportable)
      issues.push({ path, reason: ownerCapabilityCopy.fieldExportImmutable(definition.label) });
  }
  for (const key of config.product.search.resultFields) {
    if (!visibleFields.has(key)) issues.push({ path: 'product.search.resultFields', reason: ownerCapabilityCopy.searchFieldHidden(key) });
  }
  if (config.product.search.resultFields.length > 6)
    issues.push({ path: 'product.search.resultFields', reason: '搜索结果字段最多 6 个' });
  for (const [index, override] of config.measure.productOverrides.entries()) {
    const product = await db.get(
      `SELECT id FROM master_products WHERE id=? AND owner_code=? AND source_del_flag=0 FOR SHARE`,
      [override.productId, ownerCode],
    );
    if (!product)
      issues.push({ path: `measure.productOverrides.${index}`, reason: ownerCapabilityCopy.productOverrideUnknown });
  }
  if (config.catalog.columns.productCode !== null && config.catalog.columns.productCode > 8)
    issues.push({ path: 'catalog.columns.productCode', reason: '目录列位置必须在 1–8 之间' });
  // P19：显示方案只允许引用当前有效（全局 AND 货主）可见字段；客户图字段还须可导出。
  if (config.display && !config.display.inherit) {
    const check = (key: string, path: string, share: boolean) => {
      const field = effectiveByKey.get(key);
      if (!field) issues.push({ path, reason: ownerCapabilityCopy.displayFieldUnknown(key) });
      else if (!field.visible)
        issues.push({ path, reason: ownerCapabilityCopy.displayFieldHidden(field.label) });
      else if (share && !field.exportable)
        issues.push({ path, reason: ownerCapabilityCopy.displayFieldNotExportable(field.label) });
    };
    for (const [index, key] of config.display.viewFields.entries())
      check(key, `display.viewFields.${index}`, false);
    for (const [index, key] of config.display.shareFields.entries())
      check(key, `display.shareFields.${index}`, true);
  }
  return issues;
}

function changedSections(before: OwnerCapabilityConfig | null, after: OwnerCapabilityConfig) {
  const sections: ('product' | 'measure' | 'siteWork' | 'catalog' | 'display')[] = [
    'product',
    'measure',
    'siteWork',
    'catalog',
    'display',
  ];
  if (!before) return sections;
  return sections.filter(
    (section) => canonicalCapabilityJson(before[section]) !== canonicalCapabilityJson(after[section]),
  );
}

export interface CapabilitySaveCommand {
  ownerCode: string;
  input: OwnerCapabilitySaveInput;
  key: string;
  actor: Actor;
}
export async function saveOwnerCapability(db: Database, command: CapabilitySaveCommand) {
  await assertCapabilityReady(db);
  const input = ownerCapabilitySaveInputSchema.parse(command.input);
  const parsed = parseOwnerCapabilityConfig(input.config);
  if (!parsed.ok)
    throw new AppError('CAPABILITY_CONFIG_INVALID', ownerCapabilityCopy.invalid, 422, { issues: parsed.issues });
  const identityIssues = identityFieldIssues(parsed.config);
  if (identityIssues.length)
    throw new AppError('CAPABILITY_CONFIG_INVALID', identityIssues[0]!.reason, 422, { issues: identityIssues });
  const config = normalizeConfig(parsed.config);
  const issues = await capabilityIssues(db, command.ownerCode, config);
  if (issues.length)
    throw new AppError('CAPABILITY_CONFIG_INVALID', issues[0]!.reason, 422, { issues });
  const configJson = canonicalCapabilityJson(config);
  const sha256 = createHash('sha256').update(configJson).digest('hex');
  const note = input.note ?? null;
  return db.transaction(async (tx) => {
    const owner = await requireOwner(tx, command.ownerCode, true);
    await tx.get('SELECT code FROM master_owners WHERE code=? FOR UPDATE', [owner.ownerCode]);
    const active = await loadActive(tx, command.ownerCode, true);
    const replay = await replayCommand(
      tx,
      'owner.capability.save',
      command.key,
      { ownerCode: command.ownerCode, sha256, baseRevision: input.baseRevision, note },
      command.actor,
      ownerCapabilitySaveResultSchema,
    );
    if (replay) return replay;
    if (active.current?.configSha256 === sha256)
      throw new AppError('CAPABILITY_UNCHANGED', ownerCapabilityCopy.unchanged, 422);
    const expectedRevision = active.head?.revision ?? 0;
    if (input.baseRevision !== expectedRevision)
      throw new AppError('CAPABILITY_BASE_CHANGED', ownerCapabilityCopy.baseChanged, 409);
    const versionNo = Number(
      (await tx.get('SELECT MAX(version_no) AS n FROM owner_capability_versions WHERE owner_code=?', [command.ownerCode]))
        ?.n ?? 0,
    ) + 1;
    const id = randomUUID();
    await tx.run(
      `INSERT INTO owner_capability_versions(id,owner_code,version_no,config_json,config_sha256,note,created_by,created_at)
      VALUES(?,?,?,?,?,?,?,UTC_TIMESTAMP(3))`,
      [id, command.ownerCode, versionNo, configJson, sha256, note, command.actor.username],
    );
    if (active.head)
      await tx.run('UPDATE owner_capability_versions SET superseded_at=UTC_TIMESTAMP(3) WHERE id=?', [
        active.head.versionId,
      ]);
    await tx.run(
      `INSERT INTO owner_capability_heads(owner_code,active_version_id,revision,updated_at)
      VALUES(?,?,?,UTC_TIMESTAMP(3))
      ON DUPLICATE KEY UPDATE active_version_id=VALUES(active_version_id),revision=VALUES(revision),updated_at=VALUES(updated_at)`,
      [command.ownerCode, id, expectedRevision + 1],
    );
    const version = versionFromRow(
      (await tx.get('SELECT * FROM owner_capability_versions WHERE id=?', [id]))!,
      id,
    );
    const result = { version, changedSections: changedSections(active.current?.config ?? null, config) };
    await audit(tx, command.actor, {
      action: 'owner.capability.save',
      targetId: command.ownerCode,
      before: active.current
        ? { versionId: active.current.id, versionNo: active.current.versionNo, sha256: active.current.configSha256 }
        : null,
      after: {
        versionId: id,
        versionNo,
        sha256,
        changedSections: result.changedSections,
        note,
      },
    });
    await saveCommand(tx, 'owner.capability.save', command.key, {
      ownerCode: command.ownerCode,
      sha256,
      baseRevision: input.baseRevision,
      note,
    }, command.actor, result);
    return ownerCapabilitySaveResultSchema.parse(result);
  });
}

interface CapabilityResolution {
  version: OwnerCapabilityVersion | null;
  configured: boolean;
}
async function resolveCapability(
  db: Database,
  ownerCode: string,
  versionId: string | null | undefined,
): Promise<CapabilityResolution> {
  if (!(await p53CapabilityReady(db))) return { version: null, configured: false };
  if (versionId === null) return { version: null, configured: false };
  const row =
    versionId === undefined
      ? await db.get(
          `SELECT v.* FROM owner_capability_heads h JOIN owner_capability_versions v ON v.id=h.active_version_id
          WHERE h.owner_code=?`,
          [ownerCode],
        )
      : await db.get('SELECT * FROM owner_capability_versions WHERE id=?', [versionId]);
  if (!row) return { version: null, configured: false };
  if (String(row.owner_code) !== ownerCode)
    throw new AppError('CAPABILITY_NOT_FOUND', '作业设置版本与单据货主不一致', 422);
  return { version: versionFromRow(row, String(row.id)), configured: true };
}

function effectiveFields(
  config: OwnerCapabilityConfig | null,
  custom: ProductCustomDefinition[],
): OwnerCapabilityEffectiveField[] {
  const entries = new Map((config?.product.fields ?? []).map((field) => [field.fieldKey, field]));
  const fields: OwnerCapabilityEffectiveField[] = [];
  for (const base of productFieldDefaults) {
    const entry = entries.get(base.fieldKey);
    const identity = productIdentityFieldKeys.includes(base.fieldKey);
    fields.push({
      fieldKey: base.fieldKey,
      label: productFieldLabels[base.fieldKey],
      builtin: true,
      dataType: null,
      unit: null,
      decimalPlaces: null,
      options: [],
      visible: entry ? (identity ? true : entry.visible) : base.visible,
      required: entry ? (identity ? true : base.required || entry.required) : base.required,
      searchable: entry ? (identity ? true : base.searchable && entry.searchable) : base.searchable,
      exportable: entry ? (identity ? true : base.exportable && entry.exportable) : base.exportable,
      sortOrder: entry?.sortOrder ?? base.sortOrder,
    });
  }
  for (const definition of custom) {
    if (!definition.active) continue;
    const key = `cf:${definition.fieldKey}`;
    const entry = entries.get(key);
    fields.push({
      fieldKey: key,
      label: definition.label,
      builtin: false,
      dataType: definition.dataType,
      unit: definition.unit,
      decimalPlaces: definition.decimalPlaces,
      options: definition.options,
      visible: entry ? entry.visible : true,
      required: definition.required || (entry?.required ?? false),
      // 未显式配置的字段沿用全局定义（SPEC §4.2#3：有效值 = 全局 AND 货主）。
      searchable: definition.searchable && (entry?.searchable ?? true),
      exportable: definition.exportable && (entry?.exportable ?? true),
      sortOrder: entry?.sortOrder ?? definition.sortOrder,
    });
  }
  return fields.sort((left, right) => left.sortOrder - right.sortOrder || left.fieldKey.localeCompare(right.fieldKey));
}

export async function effectiveOwnerCapability(
  db: Database,
  ownerCode: string,
  options: { versionId?: string | null; productId?: string | null } = {},
): Promise<OwnerCapabilityEffective> {
  await assertCapabilityReady(db);
  const owner = await requireOwner(db, ownerCode, false);
  // 注意：本函数会被写事务（建单/保存/发布）复用，不能开启只读快照事务。
  const { version, configured } = await resolveCapability(db, ownerCode, options.versionId);
  const custom = await productCustomDefinitions(db);
  const config = version?.config ?? null;
  const fields = effectiveFields(config, custom);
  const visible = new Set(fields.filter((field) => field.visible).map((field) => field.fieldKey));
  const configuredResults = config?.product.search.resultFields ?? ['name', 'model'];
  const results = ['name', ...configuredResults.filter((key) => key !== 'name')].filter((key) => visible.has(key));
  const legacyMeasure = owner.preferredMeasureMode ?? 'package_tonne';
  const legacyPick = owner.preferredPickMode ?? 'manual';
  // P19：显示方案有效值 = 方案字段 ∩ 有效字段权限（库存/对比需 visible；客户图还需 exportable）。
  const generalDisplay = await readGeneralDisplayPlan(db);
  const override = config?.display && !config.display.inherit ? config.display : null;
  const plan = override ?? generalDisplay.config;
  const fieldByKey = new Map(fields.map((field) => [field.fieldKey, field]));
  const allowedView = (key: string) => fieldByKey.get(key)?.visible === true;
  const allowedShare = (key: string) => {
    const field = fieldByKey.get(key);
    return field?.visible === true && field.exportable === true;
  };
  const display = {
    source: (override ? 'override' : 'inherit') as 'override' | 'inherit',
    inherit: !override,
    viewFields: plan.viewFields.filter(allowedView),
    shareFields: plan.shareFields.filter(allowedShare),
    groupMode: plan.groupMode,
    stockBasis: plan.stockBasis,
    imageSplit: plan.imageSplit,
    droppedFields: [
      ...new Set([
        ...plan.viewFields.filter((key) => !allowedView(key)),
        ...plan.shareFields.filter((key) => !allowedShare(key)),
      ]),
    ],
  };
  return ownerCapabilityEffectiveSchema.parse({
    ownerCode,
    configured,
    versionId: version?.id ?? null,
    versionNo: version?.versionNo ?? null,
    fields,
    search: { resultFields: results.length ? results.slice(0, 6) : ['name'] },
    measure: {
      defaultMode: config ? config.measure.defaultMode : legacyMeasure,
      allowedModes: config ? config.measure.allowedModes : ['package_tonne', 'piece_weight'],
      productOverrides: config?.measure.productOverrides ?? [],
    },
    siteWork: { defaultPickMode: config ? config.siteWork.defaultPickMode : legacyPick },
    catalog: config ? config.catalog : defaultOwnerCatalogConfig,
    display,
  });
}

/** 建单时绑定当前生效版本；无版本或无 055 结构返回 null（历史单/系统默认）。 */
export async function currentCapabilityVersionId(db: Database, ownerCode: string): Promise<string | null> {
  if (!(await p53CapabilityReady(db))) return null;
  const row = await db.get('SELECT active_version_id FROM owner_capability_heads WHERE owner_code=?', [ownerCode]);
  return row ? String(row.active_version_id) : null;
}

export interface MeasurePolicy {
  versionId: string | null;
  configured: boolean;
  defaultMode: LineMeasureMode | null;
  allowedModes: LineMeasureMode[];
}
/**
 * 新行计量策略：显式绑定版本 > 当前生效 > 旧偏好（无版本不阻断）。
 * `versionId=undefined` 用当前版本；`null` 表示历史单/无绑定，回退旧偏好。
 */
export async function measurePolicyFor(
  db: Database,
  input: { ownerCode: string; versionId: string | null | undefined; productId?: string | null },
): Promise<MeasurePolicy> {
  const owner = await loadOwnerPreferences(db, input.ownerCode);
  const legacy = owner?.preferredMeasureMode ?? 'package_tonne';
  if (!(await p53CapabilityReady(db)))
    return { versionId: null, configured: false, defaultMode: legacy, allowedModes: ['package_tonne', 'piece_weight'] };
  const { version, configured } = await resolveCapability(db, input.ownerCode, input.versionId);
  if (!version)
    return { versionId: null, configured: false, defaultMode: legacy, allowedModes: ['package_tonne', 'piece_weight'] };
  let allowed = [...version.config.measure.allowedModes];
  let defaultMode = version.config.measure.defaultMode;
  if (input.productId) {
    const override = version.config.measure.productOverrides.find((item) => item.productId === input.productId);
    if (override) {
      const product = await db.get(
        `SELECT active,source_del_flag,owner_code FROM master_products WHERE id=?`,
        [input.productId],
      );
      // 商品停用/软删后覆盖保留但运行时忽略（P5_3_SPEC §4.4）。
      if (product && Number(product.active) === 1 && Number(product.source_del_flag) === 0)
        allowed = allowed.filter((mode) => override.allowedModes.includes(mode));
      if (override.defaultMode && override.allowedModes.includes(override.defaultMode))
        defaultMode = override.defaultMode;
    }
  }
  if (defaultMode && !allowed.includes(defaultMode)) defaultMode = null;
  return { versionId: version.id, configured, defaultMode, allowedModes: allowed };
}

/** 商品新必填（只对已配置货主生效）；返回问题清单。 */
export async function productRequiredIssues(
  db: Database,
  ownerCode: string,
  values: Record<string, unknown>,
  customFields: Record<string, unknown>,
): Promise<OwnerCapabilityIssue[]> {
  // 旧库未应用 055：没有作业设置，保持原有全局必填口径。
  if (!(await p53CapabilityReady(db))) return [];
  const effective = await effectiveOwnerCapability(db, ownerCode);
  if (!effective.configured) return [];
  const issues: OwnerCapabilityIssue[] = [];
  for (const field of effective.fields) {
    if (!field.visible || !field.required) continue;
    const raw = field.builtin ? values[field.fieldKey] : customFields[field.fieldKey.slice(3)];
    const blank =
      raw === undefined ||
      raw === null ||
      (typeof raw === 'string' && raw.trim() === '') ||
      (Array.isArray(raw) && raw.length === 0);
    if (blank) issues.push({ path: field.fieldKey, reason: `「${field.label}」为必填项` });
  }
  return issues;
}

export interface OwnerCapabilityEffectiveForDocument {
  effective: OwnerCapabilityEffective;
  active: boolean;
  catalogEnabled: boolean;
}
/** 读接口/目录上传复用：货主当前能力 + 启停状态。 */
export async function ownerCapabilityForUse(
  db: Database,
  ownerCode: string,
): Promise<OwnerCapabilityEffectiveForDocument | null> {
  const owner = await loadOwnerPreferences(db, ownerCode);
  if (!owner) return null;
  if (!(await p53CapabilityReady(db)))
    throw new AppError('SCHEMA_NOT_MIGRATED', ownerCapabilityCopy.schemaNotMigrated, 409);
  const effective = await effectiveOwnerCapability(db, ownerCode);
  return { effective, active: owner.active, catalogEnabled: effective.catalog.enabled };
}

export function capabilityVersionLabel(versionNo: number | null): string {
  return versionNo ? `v${versionNo}` : '历史未配置（系统默认）';
}
