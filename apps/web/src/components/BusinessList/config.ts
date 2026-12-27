import type { ExportKind } from '@wms/contracts';
import type { ProColumns } from '@ant-design/pro-components';
import type { Key, ReactNode } from 'react';
import type { ListSelectionRow } from './use-list-selection';
import type { BusinessListLayout } from './layout';
import type { ListColumnPreferences } from './use-list-columns';
import type { ListState } from './use-list-state';

/** B9：列表已选集合只读视图，供页头打印/导出模板等选区动作使用。 */
export interface BusinessListSelection {
  keys: Key[];
  tokens: Record<string, string>;
  rows: Record<string, ListSelectionRow>;
}

/** P25：页面在现有列设置面板附加动作时拿到的当前列偏好上下文（可选能力，其它页面不传即不渲染）。 */
export interface ColumnSettingContext<Row> {
  columns: ListColumnPreferences<Row>;
  state: ListState;
  /** 处于显式默认视图的列覆盖时，为当前默认视图名。 */
  defaultViewName?: string;
}

export interface BusinessListConfig<Row> {
  name: ExportKind;
  title: string;
  icon?: ReactNode;
  description: ReactNode;
  tableLabels?: ListTableLabels;
  extra?: ReactNode;
  columns: ProColumns<Row>[];
  rowHref?: (row: Row) => string | undefined;
  /** P8-L：双击/Space 打开只读快速预览。 */
  preview?: (row: Row) => void;
  emptyText?: ReactNode;
  exportInHeader?: boolean;
  onExportOpen?: () => void;
  designShell?: boolean;
  designViewToolbar?: boolean;
  resultCardTitle?: ReactNode;
  layout?: BusinessListLayout;
  filters?: ReactNode;
  chart?: ReactNode;
  /** 结果区之后的可展开内容（如报表趋势面板）。 */
  afterResults?: ReactNode;
  ownerBar?: ReactNode;
  /** B9：页头选区动作（如批量打印、报表导出模板）；渲染在页头动作区。 */
  selectionActions?: (selection: BusinessListSelection) => ReactNode;
  /** P25：现有结果工具栏（刷新/导出/列设置附近）的页面附加入口。 */
  resultToolbarExtra?: ReactNode;
  /** P25：现有列设置面板的附加动作。 */
  columnSettingExtra?: (context: ColumnSettingContext<Row>) => ReactNode;
}

export interface ListTableLabels {
  titleSuffix: ReactNode;
  selection: (count: number) => string;
  /** P8-L：结果条上的当前查询全量合计（来自 API summary），不是当前页。 */
  summary?: ReactNode;
}

/** Default "no rows" copy; owner-filtered lists replace it only when an owner is actually selected. */
export const LIST_EMPTY_TEXT = '没有符合条件的记录，可调整筛选条件或重置后重试';
