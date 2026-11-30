import { z } from 'zod';
import {
  customFieldDataTypeLabels,
  customFieldListQuerySchema,
  customFieldObjectTypeLabels,
  type CustomFieldItem,
} from '@wms/contracts';
import type { Database } from '../../db/mysql.ts';
import { listCustomFields } from './read.ts';

/**
 * 字段清单导出（P2-3，`P2_SPEC` §3.4）：与页面当前筛选一致，导出全部命中定义。
 * 只给中文表头/中文标签，不导出内部 UUID 或 field_key；空值按「—」。
 */
export const customFieldExportQuerySchema = customFieldListQuerySchema.pick({
  objectType: true,
  dataType: true,
  status: true,
  keyword: true,
});
export type CustomFieldExportQuery = z.infer<typeof customFieldExportQuerySchema>;

export const CUSTOM_FIELD_EXPORT_FILE_NAME = '自定义字段清单.csv';
export const CUSTOM_FIELD_EXPORT_HEADERS = [
  '对象类型',
  '字段标签',
  '数据类型',
  '单位',
  '小数位',
  '必填',
  '可搜索',
  '可导出',
  '下拉选项',
  '排序',
  '状态',
  '说明',
] as const;

const emptyCell = '—';

function csvCell(value: string): string {
  return /[",\r\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

function booleanText(value: boolean): string {
  return value ? '是' : '否';
}

function exportRow(item: CustomFieldItem): string[] {
  return [
    customFieldObjectTypeLabels[item.objectType],
    item.label,
    customFieldDataTypeLabels[item.dataType],
    item.unit ?? emptyCell,
    item.decimalPlaces === null ? emptyCell : String(item.decimalPlaces),
    booleanText(item.required),
    booleanText(item.searchable),
    booleanText(item.exportable),
    item.options.length ? item.options.join('、') : emptyCell,
    String(item.sortOrder),
    item.active ? '启用' : '停用',
    item.description ?? emptyCell,
  ];
}

export async function exportCustomFields(db: Database, input: unknown) {
  const query = customFieldExportQuerySchema.parse(input);
  const items: CustomFieldItem[] = [];
  let page = 1;
  let total = 0;
  do {
    const result = await listCustomFields(db, { ...query, page, pageSize: 200 });
    items.push(...result.items);
    total = result.total;
    page += 1;
    if (result.items.length === 0) break;
  } while (items.length < total);
  const lines = [[...CUSTOM_FIELD_EXPORT_HEADERS], ...items.map(exportRow)].map((row) => row.map(csvCell).join(','));
  return {
    fileName: CUSTOM_FIELD_EXPORT_FILE_NAME,
    body: `\uFEFF${lines.join('\r\n')}\r\n`,
  };
}
