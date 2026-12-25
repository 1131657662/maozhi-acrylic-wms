import type { Key, ReactNode } from 'react';
import type { TableProps } from 'antd';
import type { ExportKind, WebMatchedTotals } from '@wms/contracts';
import type { ListColumnPreferences } from './use-list-columns';
import type { ListState } from './use-list-state';
import type { ListSelectionRow, SelectionKeys } from './use-list-selection';
import type { ListTableSummary } from './table-summary';
import type { ListTableLabels } from './config';

export interface ListData<Row> {
  items: Row[];
  total: number;
  page: number;
  pageSize: number;
  viewToken?: string;
  rowTokens?: Record<string, string>;
  matchedTotals?: WebMatchedTotals;
}

/** P19：外部统一选择（库存查询把表格勾选与跨搜索已选合并）时，由页面接管已选集合。 */
export interface ExternalListSelection {
  keys: Key[];
  rows?: Record<string, ListSelectionRow>;
  tokens?: Record<string, string>;
  onChange: (keys: Key[]) => void;
}
export interface ListTableProps<Row> {
  tableLabels?: ListTableLabels;
  data: ListData<Row>;
  state: ListState;
  name: ExportKind;
  refreshing: boolean;
  placeholder: boolean;
  reload: () => unknown;
  selection: {
    tokens: Record<string, string>;
    keys: Key[];
    rows: Record<string, ListSelectionRow>;
    change: (keys: SelectionKeys, rows?: ListSelectionRow[]) => void;
  };
  columnPrefs: ListColumnPreferences<Row>;
  emptyText?: ReactNode;
  rowHref?: (row: Row) => string | undefined;
  exportInHeader?: boolean;
  tableSummary?: ListTableSummary<Row>;
  expandable?: TableProps<Row>['expandable'];
  /** P8-L：双击/Space 的只读快速预览；缺省时双击仍进详情。 */
  preview?: (row: Row) => void;
  /** Renders the real column pipeline (same visible columns/order/widths) with six placeholder rows. */
  skeleton?: boolean;
  /** 行选择提示文案（P19：库存查询跨搜索已选）。 */
  selectionHint?: string;
  /** 无已选时隐藏表格批量提示行。 */
  hideEmptySelectionAlert?: boolean;
  /** 不提供逐行勾选（汇总/分行等视图）。 */
  disableSelection?: boolean;
  /** P25：结果工具栏（刷新/导出/列设置附近）的页面附加入口。 */
  resultToolbarExtra?: ReactNode;
  /** P25：现有列设置面板的附加动作（渲染在重置列宽/重置列设置旁）。 */
  columnSettingExtra?: ReactNode;
}
