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
}
