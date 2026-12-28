import {
  formatCustomFieldValue,
  isInternalProductCode,
  type CustomFieldDataType,
  type CustomFieldObjectType,
} from '@wms/contracts';
import type { Database, Row } from '../../db/mysql.ts';
import type {
  MiniappActiveFieldDefinition,
  MiniappFieldPresentationContext,
  MiniappOwnerPresentation,
} from './custom-field-projection.ts';

/**
 * Phase 2a/2b 小程序共享搜索辅助：
 * - 定义/索引/回填状态读取（只读，不写索引、不回填、不扫 raw JSON）；
 * - SQL 与内存同一套 typed 匹配谓词；
 * - canonical label/valueText 命中说明；
 * - owner-capability 按行 owner 安全收紧（未知 owner 不放宽，P53 未就绪用 global defaults）。
 */

export interface MiniappSearchableDefinition {
  fieldKey: string;
  searchable: boolean;
  sortOrder: number;
}

export interface MiniappSearchFieldDefinition extends MiniappSearchableDefinition {
  label: string;
  dataType: CustomFieldDataType;
  unit: string | null;
  decimalPlaces: number | null;
}

export type MiniappIndexState = 'pending' | 'queued' | 'running' | 'failed' | 'succeeded';

export interface MiniappIndexRow {
  objectType: CustomFieldObjectType;
  objectId: string;
  fieldKey: string;
  valueText: string | null;
  valueNumber: number | null;
  valueDate: string | null;
  valueBool: number | null;
}

export interface MiniappSearchRuntime {
  indexReady: boolean;
  jobStates: Map<string, MiniappIndexState>;
  /** active + searchable + 回填 succeeded 的字段键（尚未按 owner 可见性收紧）。 */
  succeededKeys: Record<CustomFieldObjectType, Set<string>>;
}

export interface MiniappMatchedFieldValue {
  objectType: CustomFieldObjectType;
  fieldKey: string;
  label: string;
  valueText: string;
}

export interface MiniappSearchNoticeValue {
  code: 'CUSTOM_FIELD_INDEX_INCOMPLETE';
  message: '部分自定义字段尚未完成索引，暂未参与搜索';
  unindexedFields: {
    objectType: CustomFieldObjectType;
    label: string;
    state: 'pending' | 'queued' | 'running' | 'failed';
  }[];
}

export interface MiniappMatchedFieldSource {
  objectType: CustomFieldObjectType;
  definitions: readonly MiniappSearchFieldDefinition[];
  indexRows: readonly MiniappIndexRow[];
  actualValues?: Readonly<Record<string, unknown>>;
}

export interface MiniappOwnerProductSearchGroup {
  ownerCode: string;
  fields: MiniappActiveFieldDefinition[];
  externalCodeSearchable: boolean;
}

export const MINIAPP_SEARCH_OBJECT_TYPES: readonly CustomFieldObjectType[] = [
  'inbound_header',
  'inbound_line',
  'outbound_header',
  'outbound_line',
  'product',
  'batch',
  'owner',
];

const INTERNAL_PRODUCT_CODE_SQL =
  '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';

/** 实际值必须可进入 strict raw-values 契约：非空字符串、有限数字（含 0）或布尔（含 false）。 */
export function hasMiniappCustomFieldValue(value: unknown): value is string | number | boolean {
  if (typeof value === 'string') return value.trim() !== '';
  if (typeof value === 'number') return Number.isFinite(value);
  return typeof value === 'boolean';
}

/** 字段定义已按显示顺序排序；只返回 active+searchable 且实际有值的 raw fieldKey。 */
export function searchableRawFieldKeys(
  definitions: readonly MiniappSearchableDefinition[],
  values: Readonly<Record<string, unknown>>,
  allowedKeys?: ReadonlySet<string>,
): string[] {
  return definitions
    .filter(
      (definition) =>
        definition.searchable &&
        (!allowedKeys || allowedKeys.has(definition.fieldKey)) &&
        hasMiniappCustomFieldValue(values[definition.fieldKey]),
    )
    .map((definition) => definition.fieldKey);
}

/** 服务端搜索 needle：trim + 小写；空串不参与自定义字段分支。 */
export function normalizeMiniappSearchNeedle(keyword: string | null | undefined): string {
  return String(keyword ?? '').trim().toLowerCase();
}

/** LIKE 通配符转义（按序 ! → !!、% → !%、_ → !_）；用于单个绑定参数 `%...%`。 */
export function escapeMiniappLikeValue(value: string): string {
  return value.replace(/!/g, '!!').replace(/%/g, '!%').replace(/_/g, '!_');
}

export function miniappLikeContains(value: string): string {
  return `%${escapeMiniappLikeValue(value)}%`;
}

/** 非内部 UUID 的真实商品编码 SQL 谓词（与 contracts.isInternalProductCode 同一正则）。 */
export function visibleProductCodeSql(column: string): string {
  return `(${column} IS NOT NULL AND TRIM(${column}) <> '' AND LOWER(TRIM(${column})) NOT REGEXP '${INTERNAL_PRODUCT_CODE_SQL}')`;
}

/** 展示/匹配用可见商品编码：内部 UUID 返回空串；非 UUID 保留 trim 后的原值（前导零不变）。 */
export function goodsProductCode(code: string | null | undefined): string {
  if (code == null) return '';
  const trimmed = String(code).trim();
  if (trimmed === '' || isInternalProductCode(trimmed)) return '';
  return trimmed;
}

function parseNumberKeyword(needle: string): number | null {
  const value = needle.trim();
  if (!/^-?\d+(?:\.\d+)?$/.test(value)) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function parseDateKeyword(needle: string): string | null {
  const value = needle.trim();
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (year < 1 || month < 1 || month > 12 || day < 1) return null;
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  return day <= days[month - 1]! ? value : null;
}

function parseBooleanKeyword(needle: string): number | null {
  const value = needle.trim().toLowerCase();
  if (['true', '1', '是'].includes(value)) return 1;
  if (['false', '0', '否'].includes(value)) return 0;
  return null;
}

function normalizeIndexDate(value: unknown): string | null {
  if (value == null) return null;
  if (value instanceof Date) {
    const year = value.getFullYear();
    const month = String(value.getMonth() + 1).padStart(2, '0');
    const day = String(value.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }
  return String(value).slice(0, 10);
}

function indexRowRawValue(row: MiniappIndexRow): unknown {
  if (row.valueText != null) return row.valueText;
  if (row.valueNumber != null) return row.valueNumber;
  if (row.valueDate != null) return normalizeIndexDate(row.valueDate);
  if (row.valueBool != null) return Number(row.valueBool) === 1;
  return null;
}

/** 内存 typed 匹配：与 buildIndexFieldClauses 的 SQL 谓词同一口径。 */
export function matchIndexedValue(
  definition: Pick<MiniappSearchFieldDefinition, 'dataType'>,
  row: MiniappIndexRow,
  needle: string,
): boolean {
  if (!needle) return false;
  switch (definition.dataType) {
    case 'text':
    case 'select':
      return row.valueText != null && row.valueText.toLowerCase().includes(needle);
    case 'number': {
      const target = parseNumberKeyword(needle);
      return (
        target !== null &&
        row.valueNumber != null &&
        Number.isFinite(Number(row.valueNumber)) &&
        Number(row.valueNumber) === target
      );
    }
    case 'date': {
      const target = parseDateKeyword(needle);
      return target !== null && normalizeIndexDate(row.valueDate) === target;
    }
    case 'boolean': {
      const target = parseBooleanKeyword(needle);
      return target !== null && row.valueBool != null && Number(row.valueBool) === target;
    }
    default:
      return false;
  }
}

/**
 * 生成 custom_field_index 字段级 OR 谓词：每个字段 `ci.field_key=? AND <typed match>`；
 * 参数全部占位符绑定。空 needle / 无可用字段 / typed 关键字非法 -> null（该字段不参与）。
 */
export function buildIndexFieldClauses(
  definitions: readonly MiniappSearchFieldDefinition[],
  needle: string,
  alias = 'ci',
): { sql: string; values: (string | number)[] } | null {
  if (!needle) return null;
  const clauses: { sql: string; values: (string | number)[] }[] = [];
  for (const definition of definitions) {
    const values: (string | number)[] = [];
    let matchSql: string | null = null;
    switch (definition.dataType) {
      case 'text':
      case 'select':
        matchSql = `LOWER(${alias}.value_text) LIKE ? ESCAPE '!'`;
        values.push(miniappLikeContains(needle));
        break;
      case 'number': {
        const target = parseNumberKeyword(needle);
        if (target !== null) {
          matchSql = `${alias}.value_number = ?`;
          values.push(target);
        }
        break;
      }
      case 'date': {
        const target = parseDateKeyword(needle);
        if (target !== null) {
          matchSql = `${alias}.value_date = ?`;
          values.push(target);
        }
        break;
      }
      case 'boolean': {
        const target = parseBooleanKeyword(needle);
        if (target !== null) {
          matchSql = `${alias}.value_bool = ?`;
          values.push(target);
        }
        break;
      }
      default:
        break;
    }
    if (matchSql === null) continue;
    clauses.push({
      sql: `(${alias}.field_key = ? AND ${matchSql})`,
      values: [definition.fieldKey, ...values],
    });
  }
  if (!clauses.length) return null;
  return {
    sql: `(${clauses.map((clause) => clause.sql).join(' OR ')})`,
    values: clauses.flatMap((clause) => clause.values),
  };
}

const indexReadyCache = new WeakMap<object, { version: number; ready: boolean }>();

/** 036/038 之外的旧库保护：index/jobs 表缺失时不执行索引查询、不 500，searchNotice 全 pending。 */
async function miniappCustomFieldIndexReady(db: Database): Promise<boolean> {
  const cached = indexReadyCache.get(db.readCacheClock);
  if (cached && cached.version === db.readCacheClock.version) return cached.ready;
  const ready = Boolean(
    (await db.get("SHOW TABLES LIKE 'custom_field_index'")) &&
      (await db.get("SHOW TABLES LIKE 'custom_field_index_jobs'")),
  );
  indexReadyCache.set(db.readCacheClock, { version: db.readCacheClock.version, ready });
  return ready;
}

function jobStateKey(objectType: string, fieldKey: string): string {
  return `${objectType}:${fieldKey}`;
}

function isJobState(value: string): value is MiniappIndexState {
  return ['pending', 'queued', 'running', 'failed', 'succeeded'].includes(value);
}

/** 一次读取回填任务状态 + active/searchable/succeeded 字段键（按对象类型）。 */
export async function loadMiniappSearchRuntime(
  db: Database,
  context: MiniappFieldPresentationContext,
): Promise<MiniappSearchRuntime> {
  const indexReady = await miniappCustomFieldIndexReady(db);
  const jobStates = new Map<string, MiniappIndexState>();
  if (indexReady) {
    const rows = await db.all(
      'SELECT object_type AS objectType,field_key AS fieldKey,status FROM custom_field_index_jobs',
    );
    for (const row of rows) {
      const status = String(row.status);
      if (isJobState(status)) jobStates.set(jobStateKey(String(row.objectType), String(row.fieldKey)), status);
    }
  }
  const succeededKeys = Object.fromEntries(
    MINIAPP_SEARCH_OBJECT_TYPES.map((objectType) => [objectType, new Set<string>()]),
  ) as Record<CustomFieldObjectType, Set<string>>;
  if (indexReady) {
    for (const objectType of MINIAPP_SEARCH_OBJECT_TYPES) {
      for (const definition of context.definitions[objectType]) {
        if (!definition.searchable) continue;
        if (jobStates.get(jobStateKey(objectType, definition.fieldKey)) === 'succeeded')
          succeededKeys[objectType].add(definition.fieldKey);
      }
    }
  }
  return { indexReady, jobStates, succeededKeys };
}

function uniqueSearchIds(ids: Iterable<string | null | undefined> | undefined): string[] {
  if (!ids) return [];
  const result = new Set<string>();
  for (const id of ids) if (typeof id === 'string' && id.trim() !== '') result.add(id);
  return [...result].sort();
}

/**
 * 批量读取本页/本批对象的索引行（一次查询，按 objectType 分组 OR；不逐行查）。
 * 仅返回 index/jobs 就绪时的行；JS 侧仍按 succeededKeys/owner 权限再次收紧。
 */
export async function loadMiniappIndexRows(
  db: Database,
  runtime: MiniappSearchRuntime,
  idsByObject: Partial<Record<CustomFieldObjectType, Iterable<string | null | undefined>>>,
): Promise<Map<string, MiniappIndexRow[]>> {
  const result = new Map<string, MiniappIndexRow[]>();
  if (!runtime.indexReady) return result;
  const clauses: string[] = [];
  const values: (string | number)[] = [];
  for (const objectType of MINIAPP_SEARCH_OBJECT_TYPES) {
    const ids = uniqueSearchIds(idsByObject[objectType]);
    if (!ids.length) continue;
    clauses.push(`(object_type=? AND object_id IN (${ids.map(() => '?').join(',')}))`);
    values.push(objectType, ...ids);
  }
  if (!clauses.length) return result;
  const rows = await db.all(
    `SELECT object_type AS objectType,object_id AS objectId,field_key AS fieldKey,
      value_text AS valueText,value_number AS valueNumber,value_date AS valueDate,value_bool AS valueBool
     FROM custom_field_index WHERE ${clauses.join(' OR ')}`,
    values,
  );
  for (const row of rows) {
    const objectType = String(row.objectType) as CustomFieldObjectType;
    const objectId = String(row.objectId);
    const indexRow: MiniappIndexRow = {
      objectType,
      objectId,
      fieldKey: String(row.fieldKey),
      valueText: row.valueText == null ? null : String(row.valueText),
      valueNumber: row.valueNumber == null ? null : Number(row.valueNumber),
      valueDate: normalizeIndexDate(row.valueDate),
      valueBool: row.valueBool == null ? null : Number(row.valueBool),
    };
    const key = `${objectType}:${objectId}`;
    const list = result.get(key) ?? [];
    list.push(indexRow);
    result.set(key, list);
  }
  return result;
}

export function indexRowsForObject(
  indexRows: ReadonlyMap<string, readonly MiniappIndexRow[]>,
  objectType: CustomFieldObjectType,
  objectId: string | null | undefined,
): readonly MiniappIndexRow[] {
  if (!objectId) return [];
  return indexRows.get(`${objectType}:${objectId}`) ?? [];
}

/** raw values/order/searchKeys 的 canonical 字段定义来源（仅 active；searchable 由 runtime 再收紧）。 */
export function succeededDefinitionsFor(
  context: MiniappFieldPresentationContext,
  runtime: MiniappSearchRuntime,
  objectType: CustomFieldObjectType,
): MiniappActiveFieldDefinition[] {
  const succeeded = runtime.succeededKeys[objectType];
  return context.definitions[objectType].filter((definition) => succeeded.has(definition.fieldKey));
}

/** 某货主 effective visible && searchable 且 active+searchable+succeeded 的 product 定义（按 owner effective 顺序）。 */
export function ownerProductSearchDefinitions(
  context: MiniappFieldPresentationContext,
  runtime: MiniappSearchRuntime,
  ownerCode: string | null | undefined,
): MiniappActiveFieldDefinition[] {
  if (!ownerCode) return [];
  const owner = context.owners.get(ownerCode);
  if (!owner?.exists) return [];
  const definitions = new Map(context.definitions.product.map((definition) => [definition.fieldKey, definition]));
  const result: MiniappActiveFieldDefinition[] = [];
  for (const key of owner.productSearchableKeys) {
    if (!runtime.succeededKeys.product.has(key)) continue;
    const definition = definitions.get(key);
    if (definition) result.push(definition);
  }
  return result;
}

/**
 * 按货主分组构造可参与 stock keyword 的 product 字段组（含 externalCode 能力）；
 * 未知/不存在 owner 不出组（fail closed）。
 */
export function buildOwnerProductSearchGroups(
  context: MiniappFieldPresentationContext,
  runtime: MiniappSearchRuntime,
  options: { includeExternalCode?: boolean } = {},
): MiniappOwnerProductSearchGroup[] {
  const groups: MiniappOwnerProductSearchGroup[] = [];
  for (const [ownerCode, owner] of context.owners) {
    if (!owner.exists) continue;
    const fields = ownerProductSearchDefinitions(context, runtime, ownerCode);
    const externalCodeSearchable =
      options.includeExternalCode === true && owner.externalCodeVisible && owner.externalCodeSearchable;
    if (fields.length || externalCodeSearchable)
      groups.push({ ownerCode, fields, externalCodeSearchable });
  }
  return groups.sort((left, right) => left.ownerCode.localeCompare(right.ownerCode));
}

/** 查询当前库中未软删的 owner 编码（用于未显式指定货主时的可见性/notice 范围）。 */
export async function listSearchScopeOwnerCodes(db: Database): Promise<string[]> {
  const rows = await db.all('SELECT code FROM master_owners WHERE source_del_flag=0 ORDER BY code');
  return rows.map((row: Row) => String(row.code));
}

function formatMatchedValue(
  definition: MiniappSearchFieldDefinition,
  actualValue: unknown,
  indexRow: MiniappIndexRow,
): string | null {
  const shape = {
    dataType: definition.dataType,
    decimalPlaces: definition.decimalPlaces,
    unit: definition.unit,
  };
  const fromActual = formatCustomFieldValue(shape, actualValue);
  if (fromActual !== null) return fromActual;
  return formatCustomFieldValue(shape, indexRowRawValue(indexRow));
}

/**
 * 从索引命中的实际行生成 matched DTO：
 * - `valueText` 优先取记录实际值的 canonical format；实际值缺失时仅回退索引值；
 * - 调用方按对象顺序传入 sources，内部按 (objectType,fieldKey) 去重；
 * - 未命中/固定字段不进入结果。
 */
export function collectMatchedFields(
  sources: readonly MiniappMatchedFieldSource[],
  needle: string,
): MiniappMatchedFieldValue[] {
  if (!needle) return [];
  const result: MiniappMatchedFieldValue[] = [];
  const seen = new Set<string>();
  for (const source of sources) {
    const rowByKey = new Map(source.indexRows.map((row) => [row.fieldKey, row]));
    for (const definition of source.definitions) {
      const identity = `${source.objectType}:${definition.fieldKey}`;
      if (seen.has(identity)) continue;
      const indexRow = rowByKey.get(definition.fieldKey);
      if (!indexRow || !matchIndexedValue(definition, indexRow, needle)) continue;
      const valueText = formatMatchedValue(definition, source.actualValues?.[definition.fieldKey], indexRow);
      if (valueText === null) continue;
      seen.add(identity);
      result.push({
        objectType: source.objectType,
        fieldKey: definition.fieldKey,
        label: definition.label,
        valueText,
      });
    }
  }
  return result;
}

/**
 * 搜索提示：仅 active+searchable 且回填非 succeeded 的字段；product 再按本查询货主范围内
 * effective visible && searchable 收紧（隐藏/不可搜/停用 label 永不进入 notice）。
 */
export function buildMiniappSearchNotice(
  context: MiniappFieldPresentationContext,
  runtime: MiniappSearchRuntime,
  input: {
    objectTypes: readonly CustomFieldObjectType[];
    ownerCodesInScope: readonly string[];
  },
): MiniappSearchNoticeValue | undefined {
  const owners = input.ownerCodesInScope
    .map((code) => context.owners.get(code))
    .filter((owner): owner is MiniappOwnerPresentation => Boolean(owner?.exists));
  const unindexedFields: MiniappSearchNoticeValue['unindexedFields'] = [];
  for (const objectType of input.objectTypes) {
    for (const definition of context.definitions[objectType]) {
      if (!definition.searchable) continue;
      if (objectType === 'product') {
        const visibleAndSearchableForAnyOwner = owners.some((owner) =>
          owner.productSearchableKeys.includes(definition.fieldKey),
        );
        if (!visibleAndSearchableForAnyOwner) continue;
      }
      const state = runtime.jobStates.get(jobStateKey(objectType, definition.fieldKey)) ?? 'pending';
      if (state === 'succeeded') continue;
      const noticeState: 'pending' | 'queued' | 'running' | 'failed' =
        state === 'queued' || state === 'running' || state === 'failed' ? state : 'pending';
      unindexedFields.push({ objectType, label: definition.label, state: noticeState });
    }
  }
  if (!unindexedFields.length) return undefined;
  return {
    code: 'CUSTOM_FIELD_INDEX_INCOMPLETE',
    message: '部分自定义字段尚未完成索引，暂未参与搜索',
    unindexedFields,
  };
}

/** stock 行命中说明：只含 product 自定义字段；固定字段/externalCode/owner/batch 不进入。 */
export function stockProductMatchedFields(
  context: MiniappFieldPresentationContext,
  runtime: MiniappSearchRuntime,
  indexRows: ReadonlyMap<string, readonly MiniappIndexRow[]>,
  input: { ownerCode: string | null | undefined; productId: string | null | undefined; needle: string },
): MiniappMatchedFieldValue[] {
  if (!input.ownerCode || !input.productId || !input.needle) return [];
  const owner = context.owners.get(input.ownerCode);
  const product = context.products.get(input.productId);
  if (!owner?.exists || !product?.exists || product.ownerCode !== input.ownerCode) return [];
  return collectMatchedFields(
    [
      {
        objectType: 'product',
        definitions: ownerProductSearchDefinitions(context, runtime, input.ownerCode),
        indexRows: indexRowsForObject(indexRows, 'product', input.productId),
        actualValues: product.values,
      },
    ],
    input.needle,
  );
}
