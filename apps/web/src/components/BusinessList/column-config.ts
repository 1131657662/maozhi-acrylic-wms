import type { HTMLAttributes, ReactNode } from 'react';
import type { ProColumns } from '@ant-design/pro-components';
import { listFields, listCellText, type ExportKind } from '@wms/contracts';
import { COLUMN_WIDTH, clampWidth, type ColumnStates } from './column-settings';

export const columnKey = <Row>(column: ProColumns<Row>): string => String(column.key ?? column.dataIndex);

export function completeColumns<Row>(kind: ExportKind, columns: ProColumns<Row>[]): ProColumns<Row>[] {
  const missing = listFields[kind].filter(
    (field) => field.defaultHidden && !columns.some((c) => columnKey(c) === field.key),
  );
  const extras: ProColumns<Row>[] = missing.map((field) => ({
    key: field.key,
    dataIndex: field.key,
    title: field.label,
    width: COLUMN_WIDTH.fallback,
    ellipsis: { showTitle: false },
  }));
  return [
    ...columns.filter((c) => c.valueType !== 'option'),
    ...extras,
    ...columns.filter((c) => c.valueType === 'option'),
  ].map((column) => ({
    ...column,
    key: columnKey(column),
    width: clampWidth(typeof column.width === 'number' ? column.width : COLUMN_WIDTH.fallback, column.minWidth),
  }));
}

export function mergeColumns<Row>(kind: ExportKind, columns: ProColumns<Row>[], saved: ColumnStates): ColumnStates {
  return Object.fromEntries(
    columns.map((column, index) => {
      const key = columnKey(column);
      const fixed: 'left' | 'right' | undefined =
        column.fixed === true || column.fixed === 'left' || column.fixed === 'start'
          ? 'left'
          : column.fixed === 'right' || column.fixed === 'end'
            ? 'right'
            : undefined;
      const defaults = {
        show: !column.hideInTable && !listFields[kind].find((field) => field.key === key)?.defaultHidden,
        fixed,
        order: index,
        width: clampWidth(saved[key]?.width ?? Number(column.width), column.minWidth),
      };
      return [
        key,
        column.hideInSetting
          ? defaults
          : {
              ...defaults,
              ...saved[key],
              width: defaults.width,
              fixed: saved[key]?.fixed === undefined ? fixed : saved[key].fixed,
              ...(typeof column.disable === 'object' && column.disable.checkbox ? { show: true } : {}),
            },
      ];
    }),
  );
}

export function displayColumn<Row>(
  kind: ExportKind,
  column: ProColumns<Row>,
  overflowText: (text: string) => ReactNode,
): ProColumns<Row> {
  const field = listFields[kind].find((f) => f.key === column.dataIndex);
  if (!field) return column;
  const outboundQuantity =
    kind === 'outbound' && ['plannedPackages', 'actualPackages', 'remainingPackages'].includes(field.key);
  const stockQuantity = kind === 'stock' && ['packages', 'weightGrams', 'pending', 'available'].includes(field.key);
  // 库存表仓库列只显示名称；导出仍用 warehouseCode 字段保留编码，避免把编码带进表格。
  const stockWarehouse = kind === 'stock' && field.key === 'warehouseCode';
  // P18：报表页允许按规格使用短表头（如库龄五档 / 不可归龄 / 覆盖率），导出字段仍来自 listFields。
  const reportScreenTitle =
    (kind === 'report-turnover' && ['averageInventory', 'turns', 'turnoverDays'].includes(field.key)) ||
    (kind === 'report-aging' &&
      [
        'age0To30Grams',
        'age31To90Grams',
        'age91To180Grams',
        'age181To365Grams',
        'ageOver365Grams',
        'unagedGrams',
        'coverage',
      ].includes(field.key));
  const preserve =
    outboundQuantity ||
    stockQuantity ||
    stockWarehouse ||
    // P8-L：入库/出库列表时间列用页面提供的完整年份到分钟格式（导出仍按完整字段）。
    ((kind === 'inbound' || kind === 'outbound') && field.key === 'createdAt') ||
    (kind === 'inbound' && field.key === 'postingState') ||
    (kind.startsWith('report-') && ['period', 'productName'].includes(field.key)) ||
    // 周转率：页面按 §0.7 改写「平均库存/周转次数/周转天数」列名，保留页面标题。
    (kind === 'report-turnover' && ['averageInventory', 'turns', 'turnoverDays'].includes(field.key)) ||
    // P9 报表列允许页面自定义单元格（仓库/货主、包/吨双行等），保留其 render。
    ((kind.startsWith('report-') || kind === 'stock-journal') && Boolean(column.render)) ||
    // 盘点差异：单号必须可点跳对应盘点详情（REPORTS_PAGE_SPEC §0.8）。
    (kind === 'report-count-variance' && field.key === 'documentNo') ||
    (kind === 'audit' && ['action', 'objectLabel', 'result'].includes(field.key)) ||
    ['receiptNo', 'orderNo', 'status'].includes(field.key);
  return {
    ...column,
    hideInTable: false,
    // 库存列随视图改写列名（如「库存包数（合计）」），周转率按 §0.7 改写列名，均保留页面传入标题。
    title:
      outboundQuantity || stockQuantity || stockWarehouse || reportScreenTitle
        ? column.title
        : field.label,
    ellipsis: column.ellipsis === false ? false : { showTitle: false },
    onCell: (row, index) =>
      ({ ...column.onCell?.(row, index), 'data-export-field': field.key }) as HTMLAttributes<HTMLElement>,
    render:
      preserve && column.render
        ? column.render
        : (_, row) => {
            const text = listCellText(kind, field, row as Record<string, unknown>);
            return column.ellipsis === false ? text : overflowText(text);
          },
  };
}
