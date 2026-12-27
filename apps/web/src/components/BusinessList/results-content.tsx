import type { Key, ReactNode } from 'react';
import { ownerFilterCopy, type ExportKind, WEB_LIST_DEFAULT_PAGE_SIZE } from '@wms/contracts';
import { Alert, Button } from 'antd';
import { RequestError } from '../RequestError';
import { clearOwnerFilter, isUnknownOwnerError } from '../owner-filter/owner-state';
import { ListResults } from './results';
import { ListTable } from './table';
import { listFeedback } from './list-feedback';
import type { ListData } from './table';
import type { ListColumnPreferences } from './use-list-columns';
import type { ListState } from './use-list-state';
import type { ListTableSummary } from './table-summary';
import type { TableProps } from 'antd';
import type { useListSelection } from './use-list-selection';
import type { ListTableLabels } from './config';

interface Props<Row extends { id: Key }> {
  name: ExportKind;
  rowHref?: (row: Row) => string | undefined;
  exportInHeader?: boolean;
  resultCardTitle?: ReactNode;
  tableLabels?: ListTableLabels;
  emptyText?: ReactNode;
  query: {
    data?: ListData<Row>;
    error: Error | null;
    isPending: boolean;
    isFetching: boolean;
    isPlaceholderData?: boolean;
    refetch: () => unknown;
  };
  preview?: (row: Row) => void;
  state: ListState;
  selection: ReturnType<typeof useListSelection>;
  columns: ListColumnPreferences<Row>;
  summary?: ReactNode;
  tableSummary?: ListTableSummary<Row>;
  expandable?: TableProps<Row>['expandable'];
  children?: ReactNode;
  resultView?: ReactNode;
  selectionHint?: string;
  hideEmptySelectionAlert?: boolean;
  disableSelection?: boolean;
  resultToolbarExtra?: ReactNode;
  columnSettingExtra?: ReactNode;
}

export function BusinessListResults<Row extends { id: Key }>(props: Props<Row>) {
  const { query } = props;
  if (query.error) {
    // Unknown owner codes must not silently fall back to all owners (P1_2 §5).
    // R1/F25·F26：按 OWNER_NOT_FOUND 稳定业务码识别（旧无码对象由 owner-error 兼容兜底），不再仅比较中文文案。
    if (isUnknownOwnerError(query.error))
      return (
        <Alert
          type="error"
          showIcon
          title={ownerFilterCopy.unknown}
          action={<Button onClick={() => clearOwnerFilter(props.state)}>{ownerFilterCopy.clear}</Button>}
        />
      );
    return <RequestError error={query.error} retry={query.refetch} />;
  }
  if (query.isPending || !query.data) {
    // Column preferences arrive after mount; render the table skeleton only once they settle,
    // otherwise the header would visibly re-layout mid-skeleton (F1).
    if (!props.columns.ready)
      return (
        <div data-testid="list-loading" role="status" aria-busy="true" aria-label={listFeedback.loading}>
          <span className="wms-loading-visually-hidden">{listFeedback.loading}</span>
          {props.tableLabels?.titleSuffix}
        </div>
      );
    const empty: ListData<Row> = {
      items: [],
      total: 0,
      page: Number(props.state.params.page) || 1,
      pageSize: Number(props.state.params.pageSize) || WEB_LIST_DEFAULT_PAGE_SIZE,
    };
    return (
      <div data-testid="list-loading">
        {props.tableLabels?.titleSuffix}
        <ListTable
          name={props.name}
          skeleton
          data={empty}
          state={props.state}
          refreshing={false}
          placeholder
          reload={query.refetch}
          selection={props.selection}
          columnPrefs={props.columns}
          exportInHeader={props.exportInHeader}
          emptyText={props.emptyText}
          rowHref={props.rowHref}
          tableLabels={props.tableLabels}
          selectionHint={props.selectionHint}
          hideEmptySelectionAlert={props.hideEmptySelectionAlert}
          disableSelection={props.disableSelection}
          expandable={props.expandable}
        />
      </div>
    );
  }

  return (
    <div data-testid="list-results" className="business-list-results">
      {props.resultView ?? (
        <ListResults
          config={{ name: props.name, exportInHeader: props.exportInHeader, resultCardTitle: props.resultCardTitle }}
          data={query.data}
          state={props.state}
          selection={props.selection}
          tableLabels={props.tableLabels}
          columnPrefs={props.columns}
          refreshing={query.isFetching}
          placeholder={query.isPlaceholderData ?? false}
          reload={query.refetch}
          summary={props.summary}
          tableSummary={props.tableSummary}
          expandable={props.expandable}
          selectionHint={props.selectionHint}
          hideEmptySelectionAlert={props.hideEmptySelectionAlert}
          disableSelection={props.disableSelection}
          emptyText={props.emptyText}
          rowHref={props.rowHref}
          preview={props.preview}
          resultToolbarExtra={props.resultToolbarExtra}
          columnSettingExtra={props.columnSettingExtra}
        />
      )}
      {props.children}
    </div>
  );
}
