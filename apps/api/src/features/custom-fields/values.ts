import type {
  CustomFieldObjectType,
  CustomFieldsValue,
  CustomFieldValueDefinition,
} from '@wms/contracts';
import { customFieldsValueSchema, validateCustomFieldValues } from '@wms/contracts';
import type { Database, Row } from '../../db/mysql.ts';
import { AppError } from '../../shared/errors.ts';

/**
 * 自定义字段值（P2-4）：定义读取 + 按定义校验 + JSON 列存取。
 * 只读写对象表的 `custom_fields` 列；不建索引表、不做搜索/回填/导出值（P2-5），也不碰库存/流水。
 */

/** options_json 在 mysql2 下可能是已解析数组或字符串；两种都归一成字符串数组。 */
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

function customFieldValueDefinition(row: Row): CustomFieldValueDefinition {
  return {
    fieldKey: String(row.field_key),
    label: String(row.label),
    dataType: row.data_type as CustomFieldValueDefinition['dataType'],
    unit: row.unit === null || row.unit === undefined ? null : String(row.unit),
    decimalPlaces:
      row.decimal_places === null || row.decimal_places === undefined ? null : Number(row.decimal_places),
    required: Number(row.required) === 1,
    active: Number(row.active) === 1,
    options: parseOptions(row.options_json),
  };
}

/** 读取某对象的全部定义（含停用）：停用定义用于识别「历史值保留、新提交拒绝」。 */
export async function readCustomFieldValueDefinitions(
  db: Database,
  objectType: CustomFieldObjectType,
): Promise<CustomFieldValueDefinition[]> {
  const rows = await db.all(
    `SELECT field_key,label,data_type,unit,decimal_places,\`required\`,active,options_json
    FROM custom_field_defs WHERE object_type=? ORDER BY sort_order,label,id`,
    [objectType],
  );
  return rows.map(customFieldValueDefinition);
}

/** JSON 列读回：mysql2 可能返回对象或字符串；非法/空值统一回 `{}`，界面无需判空。 */
export function storedCustomFields(value: unknown): CustomFieldsValue {
  let raw = value;
  if (typeof raw === 'string') {
    try {
      raw = JSON.parse(raw);
    } catch {
      return {};
    }
  }
  if (raw === null || raw === undefined || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const parsed = customFieldsValueSchema.safeParse(raw);
  return parsed.success ? parsed.data : {};
}

/** 无值写 NULL（与迁移的默认 NULL 一致），有值写 JSON 文本。 */
export function customFieldsJson(value: CustomFieldsValue): string | null {
  return Object.keys(value).length ? JSON.stringify(value) : null;
}

/**
 * 按定义校验并归一化一次提交。`input` 省略/为空也走必填校验（新建与整体更新都要求补齐必填）；
 * `previous` 只用于保留停用字段的历史值。非法时抛 422 中文原因，不写任何行。
 */
export async function resolveCustomFieldValues(
  db: Database,
  objectType: CustomFieldObjectType,
  input: unknown,
  previous: CustomFieldsValue | null = null,
): Promise<CustomFieldsValue> {
  const definitions = await readCustomFieldValueDefinitions(db, objectType);
  const result = validateCustomFieldValues(definitions, input ?? {}, previous);
  if (result.issues.length)
    throw new AppError('CUSTOM_FIELD_VALUE_INVALID', result.issues.map((issue) => issue.message).join('；'), 422, {
      issues: result.issues,
    });
  return result.value;
}
