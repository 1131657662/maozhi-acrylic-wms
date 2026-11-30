import type { CustomFieldObjectType, CustomFieldsValue } from '@wms/contracts';
import { customFieldIndexObjectTables } from '@wms/contracts';
import type { Database, Row } from '../../db/mysql.ts';

/**
 * `custom_field_index` 读写（P2-5）：只存 active + searchable 字段的值，一行一个值。
 * 索引是派生数据：不参与库存/流水/单据状态；对象软删/作废不删索引，查询按对象有效性过滤。
 */

export interface IndexedValueRow {
  fieldKey: string;
  valueText: string | null;
  valueNumber: number | null;
  valueDate: string | null;
  valueBool: number | null;
}

export interface SearchableDefinition {
  fieldKey: string;
  label: string;
  dataType: 'text' | 'number' | 'date' | 'select' | 'boolean';
  unit: string | null;
  decimalPlaces: number | null;
  options: string[];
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

/** 某对象类型的可搜索字段（active + searchable），按 sort_order 稳定排序。 */
export async function searchableDefinitions(
  db: Database,
  objectType: CustomFieldObjectType,
): Promise<SearchableDefinition[]> {
  const rows = await db.all(
    `SELECT field_key,label,data_type,unit,decimal_places,options_json
    FROM custom_field_defs WHERE object_type=? AND active=1 AND searchable=1 ORDER BY sort_order,label,id`,
    [objectType],
  );
  return rows.map((row: Row) => ({
    fieldKey: String(row.field_key),
    label: String(row.label),
    dataType: row.data_type as SearchableDefinition['dataType'],
    unit: row.unit === null || row.unit === undefined ? null : String(row.unit),
    decimalPlaces:
      row.decimal_places === null || row.decimal_places === undefined ? null : Number(row.decimal_places),
    options: parseOptions(row.options_json),
  }));
}

/**
 * 单个字段值归一化为索引列；空值/类型不符返回 null（不建行）。
 * 写入路径已按定义校验过，这里只做库层形状兜底，绝不抛错中断业务事务。
 */
export function indexedValueRow(definition: SearchableDefinition, raw: unknown): IndexedValueRow | null {
  if (raw === undefined || raw === null) return null;
  const base = { fieldKey: definition.fieldKey, valueText: null, valueNumber: null, valueDate: null, valueBool: null };
  switch (definition.dataType) {
    case 'text':
    case 'select': {
      const text = String(raw).trim();
      return text === '' ? null : { ...base, valueText: text };
    }
    case 'number': {
      const number = Number(raw);
      return Number.isFinite(number) ? { ...base, valueNumber: number } : null;
    }
    case 'date': {
      const text = String(raw).trim();
      return /^\d{4}-\d{2}-\d{2}$/.test(text) ? { ...base, valueDate: text } : null;
    }
    case 'boolean':
      // 业务写入传 boolean；回填经 JSON_UNQUOTE 后可能是 'true'/'false'。
      return { ...base, valueBool: raw === true || raw === 1 || raw === '1' || raw === 'true' ? 1 : 0 };
  }
}

export async function insertIndexValueRows(db: Database, objectType: CustomFieldObjectType, objectId: string, rows: IndexedValueRow[]) {
  for (const row of rows)
    await db.run(
      `INSERT INTO custom_field_index
        (object_type,object_id,field_key,value_text,value_number,value_date,value_bool,updated_at)
      VALUES(?,?,?,?,?,?,?,UTC_TIMESTAMP(3))
      ON DUPLICATE KEY UPDATE value_text=VALUES(value_text),value_number=VALUES(value_number),
        value_date=VALUES(value_date),value_bool=VALUES(value_bool),updated_at=UTC_TIMESTAMP(3)`,
      [objectType, objectId, row.fieldKey, row.valueText, row.valueNumber, row.valueDate, row.valueBool],
    );
}

/**
 * 业务写入后同步索引（同一事务）：先清该对象的旧索引行，再按当前可搜索字段写回。
 * 值被清空/字段停用/取消可搜索时不会留下旧行。
 */
export async function syncCustomFieldIndex(
  db: Database,
  objectType: CustomFieldObjectType,
  objectId: string,
  value: CustomFieldsValue,
): Promise<void> {
  await db.run('DELETE FROM custom_field_index WHERE object_type=? AND object_id=?', [objectType, objectId]);
  const definitions = await searchableDefinitions(db, objectType);
  if (!definitions.length) return;
  const rows = definitions
    .map((definition) => indexedValueRow(definition, value[definition.fieldKey]))
    .filter((row): row is IndexedValueRow => row !== null);
  await insertIndexValueRows(db, objectType, objectId, rows);
}

/** 取消可搜索/停用字段时清掉该字段全部索引行。 */
export async function deleteCustomFieldIndexForField(
  db: Database,
  objectType: CustomFieldObjectType,
  fieldKey: string,
): Promise<number> {
  return (await db.run('DELETE FROM custom_field_index WHERE object_type=? AND field_key=?', [objectType, fieldKey]))
    .changes;
}

export function objectTable(objectType: CustomFieldObjectType) {
  return customFieldIndexObjectTables[objectType];
}
