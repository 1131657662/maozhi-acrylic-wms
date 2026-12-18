import {
  customFieldDataTypes,
  customFieldObjectTypes,
  type CustomFieldDataType,
  type CustomFieldListQuery,
  type CustomFieldObjectType,
} from '@wms/contracts';
import { MASTER_PAGE_SIZE, MASTER_PAGE_SIZES } from '../copy';

/**
 * P23-17：字段配置 URL 六参数白名单（objectType / dataType / status / keyword / page / pageSize）。
 * 只消费白名单，未知参数不动；非法值回退默认并清理 URL；默认值不落 URL，保持旧链接无过滤时为 `?tab=fields`。
 */
export const FIELD_QUERY_PARAMS = ['objectType', 'dataType', 'status', 'keyword', 'page', 'pageSize'] as const;

export const MAX_CUSTOM_FIELD_PAGE = 1_000_000;
const STATUS_VALUES = ['all', 'active', 'inactive'] as const;
export type CustomFieldStatus = (typeof STATUS_VALUES)[number];

export const DEFAULT_CUSTOM_FIELD_QUERY: CustomFieldListQuery = {
  page: 1,
  pageSize: MASTER_PAGE_SIZE,
  status: 'all',
  keyword: '',
};

function isObjectType(value: string): value is CustomFieldObjectType {
  return (customFieldObjectTypes as readonly string[]).includes(value);
}

function isDataType(value: string): value is CustomFieldDataType {
  return (customFieldDataTypes as readonly string[]).includes(value);
}

function isStatus(value: string): value is CustomFieldStatus {
  return (STATUS_VALUES as readonly string[]).includes(value);
}

function parsePage(raw: string | null): number {
  if (raw === null || !/^[1-9]\d*$/.test(raw)) return 1;
  const value = Number(raw);
  return Number.isSafeInteger(value) && value >= 1 && value <= MAX_CUSTOM_FIELD_PAGE ? value : 1;
}

function parsePageSize(raw: string | null): number {
  if (raw === null || !/^\d+$/.test(raw)) return MASTER_PAGE_SIZE;
  const value = Number(raw);
  return (MASTER_PAGE_SIZES as readonly number[]).includes(value) ? value : MASTER_PAGE_SIZE;
}

function parseKeyword(raw: string | null): string {
  if (raw === null) return '';
  const trimmed = raw.trim();
  return trimmed.length > 0 && trimmed.length <= 200 ? trimmed : '';
}

/** 解析 URL 中的六参数（逐字段校验，非法/未知回退默认，不抛错）。 */
export function parseCustomFieldSearch(search: URLSearchParams): CustomFieldListQuery {
  const objectType = search.get('objectType');
  const dataType = search.get('dataType');
  const status = search.get('status');
  return {
    page: parsePage(search.get('page')),
    pageSize: parsePageSize(search.get('pageSize')),
    objectType: objectType !== null && isObjectType(objectType) ? objectType : undefined,
    dataType: dataType !== null && isDataType(dataType) ? dataType : undefined,
    status: status !== null && isStatus(status) ? status : 'all',
    keyword: parseKeyword(search.get('keyword')),
  };
}

/** 把查询写回六参数：默认值不落 URL；保留 tab 等其它参数（如 `tab=fields`）。 */
export function writeCustomFieldSearch(base: URLSearchParams, query: CustomFieldListQuery): URLSearchParams {
  const params = new URLSearchParams(base);
  for (const key of FIELD_QUERY_PARAMS) params.delete(key);
  if (query.objectType) params.set('objectType', query.objectType);
  if (query.dataType) params.set('dataType', query.dataType);
  if (query.status !== 'all') params.set('status', query.status);
  if (query.keyword.trim()) params.set('keyword', query.keyword.trim());
  if (query.page !== DEFAULT_CUSTOM_FIELD_QUERY.page) params.set('page', String(query.page));
  if (query.pageSize !== DEFAULT_CUSTOM_FIELD_QUERY.pageSize) params.set('pageSize', String(query.pageSize));
  return params;
}

export function customFieldSearchString(query: CustomFieldListQuery): string {
  return writeCustomFieldSearch(new URLSearchParams(), query).toString();
}

export function hasCustomFieldFilters(query: CustomFieldListQuery): boolean {
  return Boolean(query.objectType || query.dataType || query.status !== 'all' || query.keyword.trim());
}

/** 与原 URL 的六参数比较：有非法值/非规范值（含多余默认值）时返回需重写。 */
export function canonicalCustomFieldSearch(search: URLSearchParams): {
  query: CustomFieldListQuery;
  params: URLSearchParams;
  changed: boolean;
} {
  const query = parseCustomFieldSearch(search);
  const params = writeCustomFieldSearch(search, query);
  return { query, params, changed: params.toString() !== search.toString() };
}

/** 分页越界回退（数据返回后）：超出最后一页或 total=0 且 page>1 时回第 1 页。 */
export function pageOutOfRange(query: Pick<CustomFieldListQuery, 'page' | 'pageSize'>, total: number): boolean {
  if (query.page <= 1) return false;
  const lastPage = Math.max(1, Math.ceil(total / query.pageSize));
  return query.page > lastPage;
}
