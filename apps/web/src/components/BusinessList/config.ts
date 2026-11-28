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
  emptyText?: ReactNode;
  exportInHeader?: boolean;
  onExportOpen?: () => void;
  skeleton?: boolean;
  designShell?: boolean;
  designViewToolbar?: boolean;
  resultCardTitle?: ReactNode;
  layout?: BusinessListLayout;
  filters?: ReactNode;
  chart?: ReactNode;
  ownerBar?: ReactNode;
}

export interface ListTableLabels {
  titleSuffix: ReactNode;
  selection: (count: number) => string;
}

/** Default "no rows" copy; owner-filtered lists replace it only when an owner is actually selected. */
export const LIST_EMPTY_TEXT = '没有符合条件的记录，可调整筛选条件或重置后重试';
