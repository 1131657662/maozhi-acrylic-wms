import {
  customFieldExportColumnFieldKey,
  customFieldExportColumnKey,
  customFieldIndexObjectTables,
  formatCustomFieldValue,
  isCustomFieldExportColumn,
  type CustomFieldDataType,
  type CustomFieldObjectType,
  type ExportRequest,
  type ListField,
} from '@wms/contracts';
import type { Database, Row } from '../../db/mysql.ts';
import { AppError } from '../../shared/errors.ts';

/**
 * 导出自定义字段值（P2-5，`MULTI_OWNER_SPEC` §12.4、`P2_SPEC` §4.2-17）。
 *
 * 导出请求的 `columns` 里用 `custom:<fieldKey>` 表示自定义列；服务端只接受 `active + exportable` 字段，
 * 列标题换成中文标签（不含内部字段键/UUID）。值直接读对象表的 `custom_fields`（不依赖是否可搜索），
 * 数字按「值 + 单位」与小数位显示，布尔/日期/下拉按中文口径，空值由列表导出统一显示「—」。
 * 只支持入库/出库单据汇总导出（matched_lines 与报表导出列固定，不叠加自定义列）。
 */

export interface CustomExportDefinition {
  fieldKey: string;
  label: string;
  dataType: CustomFieldDataType;
  unit: string | null;
  decimalPlaces: number | null;
}

export function customExportObjectType(request: ExportRequest): CustomFieldObjectType | null {
  if (request.kind === 'inbound') return 'inbound_header';
  if (request.kind === 'outbound') return 'outbound_header';
  return null;
}

/**
 * 解析并校验导出请求里的自定义列，返回追加到 `listFields` 之后的列定义。
 * 调用方先校验列清单（`requestedFields`），这里再按数据库里的定义做可导出判定。
 */
export async function resolveCustomExportColumns(db: Database, request: ExportRequest): Promise<ListField[]> {
  const keys = request.columns.filter(isCustomFieldExportColumn);
  if (!keys.length) return [];
  const objectType = customExportObjectType(request);
  if (!objectType || (request.schema ?? 'document_summary') !== 'document_summary')
    throw new AppError('EXPORT_COLUMNS', '自定义字段列仅适用于入库/出库单据汇总导出', 422);
  const rows = await db.all(
    `SELECT field_key,label,data_type,unit,decimal_places,active,exportable
    FROM custom_field_defs WHERE object_type=?`,
    [objectType],
  );
  const byKey = new Map(rows.map((row: Row) => [String(row.field_key), row]));
  return keys.map((key) => {
    const fieldKey = customFieldExportColumnFieldKey(key);
    const row = byKey.get(fieldKey);
    if (!row) throw new AppError('EXPORT_COLUMNS', '导出的自定义字段不存在，请刷新列设置', 422);
    if (Number(row.active) !== 1 || Number(row.exportable) !== 1)
      throw new AppError('EXPORT_COLUMNS', `「${String(row.label)}」当前不可导出`, 422);
    const field: ListField = {
      key: customFieldExportColumnKey(fieldKey),
      label: String(row.label),
      width: 20,
      type: 'text',
      total: false,
    };
    return field;
  });
}

/** 与导出列一一对应的定义（值格式化用）。 */
export async function resolveCustomExportDefinitions(
  db: Database,
  request: ExportRequest,
): Promise<CustomExportDefinition[]> {
  const objectType = customExportObjectType(request);
  if (!objectType) return [];
  const fieldKeys = request.columns.filter(isCustomFieldExportColumn).map(customFieldExportColumnFieldKey);
  if (!fieldKeys.length) return [];
  const rows = await db.all(
    `SELECT field_key,label,data_type,unit,decimal_places FROM custom_field_defs
    WHERE object_type=? AND field_key IN (${fieldKeys.map(() => '?').join(',')})`,
    [objectType, ...fieldKeys],
  );
  const byKey = new Map(rows.map((row: Row) => [String(row.field_key), row]));
  return fieldKeys.flatMap((fieldKey) => {
    const row = byKey.get(fieldKey);
    return row
      ? [
          {
            fieldKey,
            label: String(row.label),
            dataType: row.data_type as CustomFieldDataType,
            unit: row.unit === null || row.unit === undefined ? null : String(row.unit),
            decimalPlaces:
              row.decimal_places === null || row.decimal_places === undefined ? null : Number(row.decimal_places),
          },
        ]
      : [];
  });
}

function parseStored(value: unknown): Record<string, unknown> {
  let raw = value;
  if (typeof raw === 'string') {
    try {
      raw = JSON.parse(raw);
    } catch {
      return {};
    }
  }
  if (raw === null || raw === undefined || typeof raw !== 'object' || Array.isArray(raw)) return {};
  return raw as Record<string, unknown>;
}

/** 批量读一批对象的字段值，返回 `object_id -> { 'custom:<key>': 显示文本 }`。 */
export async function loadCustomExportValues(
  db: Database,
  objectType: CustomFieldObjectType,
  definitions: CustomExportDefinition[],
  ids: string[],
): Promise<Map<string, Record<string, string>>> {
  const result = new Map<string, Record<string, string>>();
  if (!definitions.length || !ids.length) return result;
  const { table, idColumn } = customFieldIndexObjectTables[objectType];
  const unique = [...new Set(ids)];
  const rows: Row[] = [];
  for (let start = 0; start < unique.length; start += 200) {
    const batch = unique.slice(start, start + 200);
    rows.push(
      ...(await db.all(
        `SELECT ${idColumn} AS id,custom_fields FROM ${table} WHERE ${idColumn} IN (${batch.map(() => '?').join(',')})`,
        batch,
      )),
    );
  }
  for (const row of rows) {
    const stored = parseStored(row.custom_fields);
    const values: Record<string, string> = {};
    for (const definition of definitions) {
      const text = formatCustomFieldValue(definition, stored[definition.fieldKey]);
      if (text !== null) values[customFieldExportColumnKey(definition.fieldKey)] = text;
    }
    result.set(String(row.id), values);
  }
  return result;
}
