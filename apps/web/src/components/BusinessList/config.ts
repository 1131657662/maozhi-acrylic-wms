import type { ExportKind } from '@wms/contracts';
import type { ProColumns } from '@ant-design/pro-components';
import type { ReactNode } from 'react';
import type { BusinessListLayout } from './layout';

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
}

export interface ListTableLabels {
  titleSuffix: ReactNode;
  selection: (count: number) => string;
  /** P8-L：结果条上的当前查询全量合计（来自 API summary），不是当前页。 */
  summary?: ReactNode;
}

/** Default "no rows" copy; owner-filtered lists replace it only when an owner is actually selected. */
export const LIST_EMPTY_TEXT = '没有符合条件的记录，可调整筛选条件或重置后重试';
