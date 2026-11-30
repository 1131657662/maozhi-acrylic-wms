import {
  customFieldItemSchema,
  customFieldListQuerySchema,
  customFieldPageSchema,
  type CustomFieldDataType,
  type CustomFieldItem,
  type CustomFieldListQuery,
  type CustomFieldObjectType,
} from '@wms/contracts';
import type { Database, Row } from '../../db/mysql.ts';
import { isoDate } from '../../db/dates.ts';
import { AppError } from '../../shared/errors.ts';
import { likePattern } from '../master-data/search-query.ts';

/**
 * 自定义字段定义读模型（P2-3）：只读 `custom_field_defs`，不碰任何对象表、值或索引。
 * 对象类型/数据类型只回业务枚举，界面按契约标签映射中文。
 */
const customFieldSelect = `SELECT id,object_type,field_key,label,data_type,unit,decimal_places,\`required\`,
  searchable,exportable,options_json,sort_order,active,description,updated_at
  FROM custom_field_defs`;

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

export function customFieldItem(row: Row): CustomFieldItem {
  return customFieldItemSchema.parse({
    id: row.id,
    objectType: row.object_type,
    fieldKey: row.field_key,
    label: row.label,
    dataType: row.data_type,
    unit: row.unit ?? null,
    decimalPlaces: row.decimal_places === null || row.decimal_places === undefined ? null : Number(row.decimal_places),
    required: Number(row.required) === 1,
    searchable: Number(row.searchable) === 1,
    exportable: Number(row.exportable) === 1,
    options: parseOptions(row.options_json),
    sortOrder: Number(row.sort_order),
    active: Number(row.active) === 1,
    description: row.description ?? null,
    updatedAt: isoDate(row.updated_at),
  });
}

const objectTypeOrder: CustomFieldObjectType[] = [
  'inbound_header',
  'inbound_line',
  'outbound_header',
  'outbound_line',
  'product',
  'batch',
  'owner',
];

/** 筛选：对象类型、数据类型、状态、关键字（标签/字段键）；默认按对象类型固定序 + sort_order。 */
function customFieldFilter(query: CustomFieldListQuery) {
  const clauses: string[] = [];
  const values: string[] = [];
  if (query.objectType) {
    clauses.push('object_type=?');
    values.push(query.objectType);
  }
  if (query.dataType) {
    clauses.push('data_type=?');
    values.push(query.dataType);
  }
  if (query.keyword) {
    clauses.push("(label LIKE ? ESCAPE '!' OR field_key LIKE ? ESCAPE '!')");
    values.push(likePattern(query.keyword), likePattern(query.keyword));
  }
  if (query.status !== 'all') clauses.push(`active=${query.status === 'active' ? 1 : 0}`);
  return { sql: clauses.length ? clauses.join(' AND ') : '1=1', values };
}

export async function listCustomFields(db: Database, input: unknown) {
  const query = customFieldListQuerySchema.parse(input);
  const filter = customFieldFilter(query);
  const fieldOrder = `FIELD(object_type,${objectTypeOrder.map(() => '?').join(',')})`;
  return db.readSnapshot(async (tx) => {
    const total = Number(
      (await tx.get(`SELECT COUNT(*) AS n FROM custom_field_defs WHERE ${filter.sql}`, filter.values))?.n,
    );
    const rows = await tx.all(
      `${customFieldSelect} WHERE ${filter.sql}
      ORDER BY ${fieldOrder},sort_order,label,id LIMIT ? OFFSET ?`,
      [...filter.values, ...objectTypeOrder, query.pageSize, (query.page - 1) * query.pageSize],
    );
    return customFieldPageSchema.parse({
      items: rows.map(customFieldItem),
      total,
      page: query.page,
      pageSize: query.pageSize,
    });
  });
}

export async function readCustomField(db: Database, id: string) {
  const row = await db.get(`${customFieldSelect} WHERE id=?`, [id]);
  if (!row) throw new AppError('CUSTOM_FIELD_NOT_FOUND', '自定义字段不存在', 404);
  return customFieldItem(row);
}

export type CustomFieldDefinition = Omit<CustomFieldItem, 'id' | 'updatedAt'>;
export type { CustomFieldDataType, CustomFieldObjectType };
