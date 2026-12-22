import { randomUUID } from 'node:crypto';
import {
  createCustomFieldSchema,
  updateCustomFieldSchema,
  type CreateCustomFieldInput,
  type CustomFieldItem,
  type UpdateCustomFieldInput,
} from '@wms/contracts';
import type { Database } from '../../db/mysql.ts';
import { audit, type Actor } from '../../shared/audit.ts';
import { AppError } from '../../shared/errors.ts';
import { readCustomField, type CustomFieldDefinition } from './read.ts';
import { clearCustomFieldBackfill, enqueueCustomFieldBackfill, kickCustomFieldBackfill } from './backfill.ts';
export { listCustomFields, readCustomField } from './read.ts';

/** 下拉选项去空白并拒绝空项/重复项；服务端兜底，界面同样逐行校验。 */
function normalizeOptions(options: string[] | undefined): string[] | null {
  if (options === undefined) return null;
  const trimmed = options.map((option) => option.trim());
  if (trimmed.some((option) => !option))
    throw new AppError('CUSTOM_FIELD_OPTION_REQUIRED', '下拉选项不能为空', 422);
  if (new Set(trimmed).size !== trimmed.length)
    throw new AppError('CUSTOM_FIELD_OPTION_DUPLICATE', '下拉选项不能重复', 422);
  return trimmed;
}

function normalizeText(value: string | null | undefined): string | null {
  if (value === undefined || value === null) return null;
  const trimmed = value.trim();
  return trimmed === '' ? null : trimmed;
}

/**
 * 最终定义语义（P2-3）：单位/小数位只在数字字段；下拉至少 1 项；非下拉不得带选项；
 * 数字小数位 0–6（默认 0）。这里对「合并后的值」统一校验，不因更新只传部分字段而漏判。
 */
function assertSemantics(definition: CustomFieldDefinition): void {
  if (definition.dataType === 'number') {
    if (definition.decimalPlaces === null)
      throw new AppError('CUSTOM_FIELD_DECIMAL_REQUIRED', '数字型自定义字段的小数位必须在 0 到 6 之间', 422);
    if (definition.unit !== null && definition.unit.length > 16)
      throw new AppError('CUSTOM_FIELD_UNIT_TOO_LONG', '单位最多 16 个字符', 422);
  } else if (definition.unit !== null || definition.decimalPlaces !== null) {
    throw new AppError('CUSTOM_FIELD_NUMBER_META_ONLY', '单位与小数位只适用于数字型自定义字段', 422);
  }
  if (definition.dataType === 'select') {
    if (definition.options.length === 0)
      throw new AppError('CUSTOM_FIELD_OPTIONS_REQUIRED', '下拉型自定义字段至少需要一个选项', 422);
  } else if (definition.options.length > 0) {
    throw new AppError('CUSTOM_FIELD_OPTIONS_ONLY_SELECT', '只有下拉型自定义字段可以设置选项', 422);
  }
}

function createDefinition(input: CreateCustomFieldInput): CustomFieldDefinition {
  const options = normalizeOptions(input.options);
  if (input.dataType !== 'number' && (input.unit != null || input.decimalPlaces != null))
    throw new AppError('CUSTOM_FIELD_NUMBER_META_ONLY', '单位与小数位只适用于数字型自定义字段', 422);
  if (input.dataType !== 'select' && options && options.length > 0)
    throw new AppError('CUSTOM_FIELD_OPTIONS_ONLY_SELECT', '只有下拉型自定义字段可以设置选项', 422);
  const definition: CustomFieldDefinition = {
    objectType: input.objectType,
    fieldKey: input.fieldKey,
    label: input.label,
    dataType: input.dataType,
    unit: input.dataType === 'number' ? normalizeText(input.unit) : null,
    decimalPlaces: input.dataType === 'number' ? (input.decimalPlaces ?? 0) : null,
    required: input.required ?? false,
    searchable: input.searchable ?? false,
    exportable: input.exportable ?? false,
    options: input.dataType === 'select' ? (options ?? []) : [],
    sortOrder: input.sortOrder ?? 0,
    active: input.active ?? true,
    description: normalizeText(input.description),
  };
  assertSemantics(definition);
  return definition;
}

async function assertFieldKeyFree(
  db: Database,
  objectType: string,
  fieldKey: string,
  exceptId?: string,
): Promise<void> {
  const row = await db.get(
    `SELECT id FROM custom_field_defs WHERE object_type=? AND field_key=?${exceptId ? ' AND id<>?' : ''} LIMIT 1`,
    [objectType, fieldKey, ...(exceptId ? [exceptId] : [])],
  );
  if (row) throw new AppError('CUSTOM_FIELD_EXISTS', '该对象下已存在相同键名', 422);
}

export async function createCustomField(db: Database, input: unknown, actor: Actor) {
  const definition = createDefinition(createCustomFieldSchema.parse(input));
  let created: CustomFieldItem;
  try {
    created = await db.transaction(async (tx) => {
      await assertFieldKeyFree(tx, definition.objectType, definition.fieldKey);
      const id = randomUUID();
      await tx.run(
        `INSERT INTO custom_field_defs(id,object_type,field_key,label,data_type,unit,decimal_places,
          \`required\`,searchable,exportable,options_json,sort_order,active,description,created_at,updated_at)
        VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,UTC_TIMESTAMP(3),UTC_TIMESTAMP(3))`,
        [
          id,
          definition.objectType,
          definition.fieldKey,
          definition.label,
          definition.dataType,
          definition.unit,
          definition.decimalPlaces,
          Number(definition.required),
          Number(definition.searchable),
          Number(definition.exportable),
          definition.dataType === 'select' ? JSON.stringify(definition.options) : null,
          definition.sortOrder,
          Number(definition.active),
          definition.description,
        ],
      );
      const after = await readCustomField(tx, id);
      // 可搜索字段（P2-5）：定义落库后立即排队回填，回填完成前该字段不参与筛选。
      if (definition.searchable && definition.active)
        await enqueueCustomFieldBackfill(tx, {
          objectType: definition.objectType,
          fieldKey: definition.fieldKey,
          requestedBy: actor.username,
        });
      await audit(tx, actor, { action: 'custom-field.create', targetId: id, before: null, after });
      return after;
    });
  } catch (error) {
    return customFieldWriteError(error);
  }
  if (definition.searchable && definition.active) kickCustomFieldBackfill(db);
  return created;
}

function mergedDefinition(
  before: CustomFieldDefinition,
  input: UpdateCustomFieldInput,
): CustomFieldDefinition {
  if (input.objectType !== undefined && input.objectType !== before.objectType)
    throw new AppError('CUSTOM_FIELD_OBJECT_IMMUTABLE', '对象类型创建后不可修改', 422);
  if (input.fieldKey !== undefined && input.fieldKey !== before.fieldKey)
    throw new AppError('CUSTOM_FIELD_KEY_IMMUTABLE', '自定义字段标识创建后不可修改', 422);
  if (input.dataType !== undefined && input.dataType !== before.dataType)
    throw new AppError('CUSTOM_FIELD_TYPE_IMMUTABLE', '数据类型创建后不可修改', 422);
  if (before.dataType !== 'number' && (input.unit != null || input.decimalPlaces != null))
    throw new AppError('CUSTOM_FIELD_NUMBER_META_ONLY', '单位与小数位只适用于数字型自定义字段', 422);
  if (before.dataType !== 'select' && input.options && input.options.length > 0)
    throw new AppError('CUSTOM_FIELD_OPTIONS_ONLY_SELECT', '只有下拉型自定义字段可以设置选项', 422);
  const options = normalizeOptions(input.options);
  const definition: CustomFieldDefinition = {
    objectType: before.objectType,
    fieldKey: before.fieldKey,
    label: input.label ?? before.label,
    dataType: before.dataType,
    unit: input.unit === undefined ? before.unit : normalizeText(input.unit),
    decimalPlaces:
      input.decimalPlaces === undefined
        ? before.decimalPlaces
        : before.dataType === 'number'
          ? (input.decimalPlaces ?? 0)
          : input.decimalPlaces,
    required: input.required ?? before.required,
    searchable: input.searchable ?? before.searchable,
    exportable: input.exportable ?? before.exportable,
    options: options === null ? before.options : before.dataType === 'select' ? options : [],
    sortOrder: input.sortOrder ?? before.sortOrder,
    active: input.active ?? before.active,
    description: input.description === undefined ? before.description : normalizeText(input.description),
  };
  assertSemantics(definition);
  return definition;
}

/** 可搜索状态（active + searchable）变化时维护索引：开启排队回填，关闭清索引与任务。 */
function searchableState(definition: { searchable: boolean; active: boolean }): boolean {
  return definition.searchable && definition.active;
}

export async function updateCustomField(db: Database, id: string, input: unknown, actor: Actor) {
  const data = updateCustomFieldSchema.parse(input);
  let updated: CustomFieldItem, backfillQueued = false;
  try {
    updated = await db.transaction(async (tx) => {
      const row = await tx.get('SELECT id FROM custom_field_defs WHERE id=? FOR UPDATE', [id]);
      if (!row) throw new AppError('CUSTOM_FIELD_NOT_FOUND', '自定义字段不存在', 404);
      const before = await readCustomField(tx, id);
      const definition = mergedDefinition(before, data);
      // 字段键不可改，唯一性检查只作为并发/异常数据的兜底。
      await assertFieldKeyFree(tx, definition.objectType, definition.fieldKey, id);
      await tx.run(
        `UPDATE custom_field_defs SET label=?,unit=?,decimal_places=?,\`required\`=?,searchable=?,exportable=?,
          options_json=?,sort_order=?,active=?,description=?,updated_at=UTC_TIMESTAMP(3)
        WHERE id=?`,
        [
          definition.label,
          definition.unit,
          definition.decimalPlaces,
          Number(definition.required),
          Number(definition.searchable),
          Number(definition.exportable),
          definition.dataType === 'select' ? JSON.stringify(definition.options) : null,
          definition.sortOrder,
          Number(definition.active),
          definition.description,
          id,
        ],
      );
      // P2-5：可搜索从无到有（含停用后重新启用）→ 重新排队回填；从有到无 → 清索引与任务。
      if (searchableState(definition) && !searchableState(before)) {
        await enqueueCustomFieldBackfill(tx, {
          objectType: definition.objectType,
          fieldKey: definition.fieldKey,
          requestedBy: actor.username,
        });
        backfillQueued = true;
      } else if (!searchableState(definition) && searchableState(before)) {
        // 停用/取消可搜索：索引只保留 active + searchable 字段的值，任务行一并清掉。
        await clearCustomFieldBackfill(tx, definition.objectType, definition.fieldKey);
      }
      const after = await readCustomField(tx, id);
      await audit(tx, actor, { action: 'custom-field.update', targetId: id, before, after });
      return after;
    });
  } catch (error) {
    return customFieldWriteError(error);
  }
  if (backfillQueued) kickCustomFieldBackfill(db);
  return updated;
}

function customFieldWriteError(error: unknown): never {
  if (typeof error === 'object' && error !== null && 'code' in error) {
    if (error.code === 'ER_DUP_ENTRY')
      throw new AppError('CUSTOM_FIELD_EXISTS', '该对象下已存在相同键名', 422);
    if (error.code === 'ER_CHECK_CONSTRAINT_VIOLATED')
    throw new AppError('CUSTOM_FIELD_INVALID', '自定义字段定义不符合规则', 422);
  }
  throw error;
}
