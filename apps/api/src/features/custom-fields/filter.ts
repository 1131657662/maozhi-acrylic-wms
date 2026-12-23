import {
  CUSTOM_FIELD_FILTER_PREFIX,
  CUSTOM_FIELD_FILTER_TEXT_MAX,
  type CustomFieldIndexState,
  type CustomFieldObjectType,
} from '@wms/contracts';
import type { Database } from '../../db/mysql.ts';
import { AppError } from '../../shared/errors.ts';

/**
 * 列表「按自定义字段值筛选」（P2-5，`MULTI_OWNER_SPEC` §12.4）。
 *
 * 参数：`cf.<fieldKey>=<值>`，重复出现表示同一字段取「或」。
 * 只接受 `active + searchable` 且回填成功的字段；未知/停用/未回填一律 422 中文原因
 * （未回填时带进度，界面据此置灰）。匹配语义：文本=包含；下拉/数字/日期/布尔=精确匹配。
 * 查询全部走 EXISTS 子查询 + 参数绑定，不拼值 SQL，也不影响既有筛选条件。
 */

export interface CustomFieldFilter {
  fieldKey: string;
  values: string[];
}

export interface CustomFieldPredicate {
  sql: string;
  values: (string | number)[];
}

/** 从原始 query 中摘出 `cf.*`：其余参数原样返回，交回各列表自己的严格 schema。 */
export function takeCustomFieldFilters(raw: unknown): {
  query: Record<string, unknown>;
  filters: CustomFieldFilter[];
} {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { query: {}, filters: [] };
  const query: Record<string, unknown> = {},
    grouped = new Map<string, string[]>();
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    if (!key.startsWith(CUSTOM_FIELD_FILTER_PREFIX)) {
      query[key] = value;
      continue;
    }
    const fieldKey = key.slice(CUSTOM_FIELD_FILTER_PREFIX.length);
    const values = grouped.get(fieldKey) ?? [];
    for (const entry of Array.isArray(value) ? value : [value])
      if (typeof entry === 'string' && entry.trim() !== '') values.push(entry.trim());
    grouped.set(fieldKey, values);
  }
  return {
    query,
    filters: [...grouped.entries()].map(([fieldKey, values]) => ({ fieldKey, values })),
  };
}

function likeContains(value: string): string {
  return `%${value.replace(/[!%_]/g, '!$&')}%`;
}

function isCalendarDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number) as [number, number, number];
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

function booleanValue(raw: string): number | null {
  if (['true', '1', '是'].includes(raw)) return 1;
  if (['false', '0', '否'].includes(raw)) return 0;
  return null;
}

interface FilterDefinition {
  fieldKey: string;
  label: string;
  dataType: 'text' | 'number' | 'date' | 'select' | 'boolean';
  options: string[];
}

/** 单字段的条件片段；非法取值/选项 422，错误信息只用中文标签，不回显内部字段键。 */
function conditionFor(
  definition: FilterDefinition,
  values: string[],
  alias: string,
): { sql: string; values: (string | number)[] } {
  const label = definition.label;
  switch (definition.dataType) {
    case 'text': {
      if (values.some((value) => value.length > CUSTOM_FIELD_FILTER_TEXT_MAX))
        throw new AppError('CUSTOM_FIELD_FILTER_INVALID', `「${label}」筛选值过长`, 422);
      return {
        sql: `(${values.map(() => `${alias}.value_text LIKE ? ESCAPE '!'`).join(' OR ')})`,
        values: values.map(likeContains),
      };
    }
    case 'select': {
      const unknown = values.filter((value) => !definition.options.includes(value));
      if (unknown.length)
        throw new AppError(
          'CUSTOM_FIELD_FILTER_INVALID',
          `「${label}」只能选择：${definition.options.join('、')}`,
          422,
        );
      return {
        sql: `${alias}.value_text IN (${values.map(() => '?').join(',')})`,
        values,
      };
    }
    case 'number': {
      const numbers = values.map((value) => Number(value));
      if (numbers.some((value) => !Number.isFinite(value)))
        throw new AppError('CUSTOM_FIELD_FILTER_INVALID', `「${label}」筛选值必须是数字`, 422);
      return {
        sql: `${alias}.value_number IN (${numbers.map(() => '?').join(',')})`,
        values: numbers,
      };
    }
    case 'date': {
      if (values.some((value) => !isCalendarDate(value)))
        throw new AppError('CUSTOM_FIELD_FILTER_INVALID', `「${label}」筛选值必须是有效日期（YYYY-MM-DD）`, 422);
      return {
        sql: `${alias}.value_date IN (${values.map(() => '?').join(',')})`,
        values,
      };
    }
    case 'boolean': {
      const flags = values.map(booleanValue);
      if (flags.some((value) => value === null))
        throw new AppError('CUSTOM_FIELD_FILTER_INVALID', `「${label}」筛选值只能是「是」或「否」`, 422);
      return {
        sql: `${alias}.value_bool IN (${flags.map(() => '?').join(',')})`,
        values: flags as number[],
      };
    }
  }
}

/**
 * 校验筛选并生成 EXISTS 条件；`idExpression` 是外层列表的对象身份列（如 `r.id`）。
 * 回填未完成/失败时抛 422 并给出进度，前端据此提示「回填中，暂不能筛选」。
 */
export async function resolveCustomFieldFilters(
  db: Database,
  objectType: CustomFieldObjectType,
  filters: CustomFieldFilter[] | undefined,
  idExpression: string,
): Promise<CustomFieldPredicate[]> {
  if (!filters?.length) return [];
  const definitions = await db.all(
    `SELECT field_key,label,data_type,options_json,active,searchable FROM custom_field_defs WHERE object_type=?`,
    [objectType],
  );
  const byKey = new Map(
    definitions.map((row) => [
      String(row.field_key),
      {
        fieldKey: String(row.field_key),
        label: String(row.label),
        dataType: row.data_type as FilterDefinition['dataType'],
        active: Number(row.active) === 1,
        searchable: Number(row.searchable) === 1,
        options: (() => {
          const raw = row.options_json;
          if (Array.isArray(raw)) return raw.map((item) => String(item));
          if (typeof raw !== 'string') return [];
          try {
            const parsed: unknown = JSON.parse(raw);
            return Array.isArray(parsed) ? parsed.map((item) => String(item)) : [];
          } catch {
            return [];
          }
        })(),
      },
    ]),
  );
  const jobs = new Map(
    (
      await db.all('SELECT field_key,status,total,processed FROM custom_field_index_jobs WHERE object_type=?', [
        objectType,
      ])
    ).map((row) => [String(row.field_key), row]),
  );
  const predicates: CustomFieldPredicate[] = [];
  for (const [index, filter] of filters.entries()) {
    const definition = byKey.get(filter.fieldKey);
    if (!definition)
      throw new AppError('CUSTOM_FIELD_FILTER_UNKNOWN', '筛选的自定义字段不存在或已删除', 422);
    if (!definition.active || !definition.searchable)
      throw new AppError('CUSTOM_FIELD_NOT_SEARCHABLE', `「${definition.label}」不支持按值筛选`, 422);
    const job = jobs.get(filter.fieldKey);
    const state: CustomFieldIndexState = (job?.status as CustomFieldIndexState | undefined) ?? 'pending';
    if (state === 'failed')
      throw new AppError(
        'CUSTOM_FIELD_NOT_INDEXED',
        `「${definition.label}」索引回填失败，暂不能筛选；请在字段配置里重试回填`,
        422,
      );
    if (state !== 'succeeded')
      throw new AppError(
        'CUSTOM_FIELD_NOT_INDEXED',
        `「${definition.label}」索引回填未完成（${Number(job?.processed ?? 0)}/${Number(job?.total ?? 0)}），暂不能筛选`,
        422,
      );
    if (!filter.values.length) continue;
    const alias = `cfi_${index}`;
    const condition = conditionFor(definition, filter.values, alias);
    predicates.push({
      sql: `EXISTS (SELECT 1 FROM custom_field_index ${alias}
        WHERE ${alias}.object_type=? AND ${alias}.field_key=? AND ${alias}.object_id=${idExpression}
          AND ${condition.sql})`,
      values: [objectType, filter.fieldKey, ...condition.values],
    });
  }
  return predicates;
}
