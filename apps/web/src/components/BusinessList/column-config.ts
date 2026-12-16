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

/** P21 §6.4（L3 E3 收敛）：仅入/出库列表对新增的 containerNo 启用自动补入；其他列与其他 kind 保持既有合并行为（D-10）。 */
const autoAddsContainerColumn = (kind: ExportKind): boolean => kind === 'inbound' || kind === 'outbound';

/**
 * P21 §6.4（L3 E3 收敛）：仅对新增的「柜号」列做自动插入（按默认前驱车号后）。
 * 其余列（含 action/option 列、status/postingState 等未持久化/缺失列）不按前驱插入，
 * 保持旧合并得到的相对顺序（旧 order = saved.order ?? 默认 index）；仅在插入柜号后统一重编号 0..n-1。
 * saved 已显式给出柜号 order（新偏好/保存视图/默认视图）时不调整，原样返回旧合并结果。
 * hideInSetting 列忽略 saved 且不参与重编号，其占位不干扰其他列的编号。
 */
function autoAddContainerNoOrders<Row>(
  columns: ProColumns<Row>[],
  merged: ColumnStates,
  saved: ColumnStates,
): Map<string, number> | null {
  if (typeof saved.containerNo?.order === 'number') return null;
  const entries = columns
    .map((column, index) => ({ key: columnKey(column), index, hideInSetting: Boolean(column.hideInSetting) }))
    .filter((entry) => !entry.hideInSetting);
  const target = entries.findIndex((entry) => entry.key === 'containerNo');
  if (target < 0) return null;
  const legacyOrder = (entry: (typeof entries)[number]) => merged[entry.key]?.order ?? entry.index;
  const sequence = entries
    .slice()
    .sort((left, right) => legacyOrder(left) - legacyOrder(right) || left.index - right.index)
    .map((entry) => entry.key);
  const predecessor = target > 0 ? entries[target - 1]!.key : null;
  const rest = sequence.filter((key) => key !== 'containerNo');
  const after = predecessor === null ? -1 : rest.indexOf(predecessor);
  if (after >= 0) rest.splice(after + 1, 0, 'containerNo');
  else rest.unshift('containerNo');
  return new Map(rest.map((key, order) => [key, order]));
}

export function mergeColumns<Row>(kind: ExportKind, columns: ProColumns<Row>[], saved: ColumnStates): ColumnStates {
  const merged: ColumnStates = Object.fromEntries(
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
  if (!autoAddsContainerColumn(kind)) return merged;
  const orders = autoAddContainerNoOrders(columns, merged, saved);
  if (!orders) return merged;
  return Object.fromEntries(
    Object.entries(merged).map(([key, state]) => {
      const order = orders.get(key);
      return [key, order === undefined ? state : { ...state, order }];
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
    // P21：出库车号/柜号单元格由页面渲染多趟摘要 + 完整查看（Popover），保留页面自定义 render。
    (kind === 'outbound' && ['vehicleNo', 'containerNo'].includes(field.key)) ||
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
