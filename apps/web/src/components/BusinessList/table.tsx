import { WEB_LIST_PAGE_SIZES, tonnes } from '@wms/contracts';
import type { ListTableProps } from './table-types';
export type { ListData } from './table-types';
import { LIST_EMPTY_TEXT } from './config';
import { ListExportPanel } from './list-export';
import { ColumnReset } from './column-reset';
import { useColumnLayout } from './use-column-layout';
import { ResizeEnabled, ResizeHeader, type ResizeHeaderProps } from './resize-header';
import { useMatchedExpansion } from './use-matched-expansion';
import { COLUMN_WIDTH } from './column-settings';
import { useMemo, type Key, type KeyboardEvent } from 'react';
import { Button, Skeleton, Spin, theme } from 'antd';
import { ProTable } from '@ant-design/pro-components';
import { useLocation, useNavigate } from '@umijs/max';
import { BatchReverseActions, type BatchRow } from './batch-actions';
import type { ListSelectionRow } from './use-list-selection';
import { documentNumber, isEligible, exclusionReason, isTextEntry } from './table-helpers';
import { useRowInteractions } from './use-row-interactions';
import { tableChange } from './table-change';
import { internalDestination, outboundDetailPath } from '../../features/outbound/list-route';
import { listFeedback } from './list-feedback';
import { renderTableSummary } from './table-summary';
import '../loading/style.css';

const SKELETON_ROWS = 6;

function skeletonCell() {
  return <Skeleton.Input active block size="small" style={{ width: '70%', minWidth: 0, height: 12 }} />;
}

function skeletonToolbar(exportInHeader?: boolean) {
  const slot = (key: string, width: number) => (
    <span key={key} className="business-list-toolbar-slot">
      <Skeleton.Input active size="small" style={{ width, minWidth: 0, height: 24 }} />
    </span>
  );
  return [slot('refresh', 24), ...(exportInHeader ? [] : [slot('export', 88)]), slot('settings', 24)];
}

export function ListTable<Row extends { id: Key }>(props: ListTableProps<Row>) {
  const { keys: selected, change: setSelected } = props.selection;
  const { data, state, name, columnPrefs } = props;
  const skeleton = Boolean(props.skeleton);
  const { token } = theme.useToken();
  const location = useLocation();
  const navigate = useNavigate();
  const configured = useMemo(
    () =>
      columnPrefs.configured
        .filter((column) => column.dataIndex !== 'matchedSummary' || Boolean(state.params.productCodes))
        .map((column) => ({
          ...column,
          sortOrder:
            state.hasExplicitSort && column.dataIndex === state.params.sortBy
              ? ((state.params.direction === 'asc' ? 'ascend' : 'descend') as 'ascend' | 'descend')
              : null,
        })),
    [
      columnPrefs.configured,
      state.params.productCodes,
      state.params.sortBy,
      state.params.direction,
      state.hasExplicitSort,
    ],
  );
  const reverseLookup = name === 'inbound' || name === 'outbound';
  const lifecycleKind = reverseLookup ? name : null;
  const selectedRows = data.items.filter((row) => selected.includes(row.id));
  const currentSelectionRows: ListSelectionRow[] = data.items.map((row) => ({
    id: row.id,
    number: documentNumber(name, row),
    eligible: isEligible(name, row),
    exclusionReason: exclusionReason(name, row),
  }));
  const batchRows: BatchRow[] = Object.values(props.selection.rows)
    .filter((row) => selected.some((id) => String(id) === String(row.id)) && row.eligible)
    .map((row) => ({ id: String(row.id), number: row.number ?? String(row.id) }));
  const openDetail = (row: Row) => {
    if (!reverseLookup) return;
    const path = name === 'outbound' ? outboundDetailPath(row) : `/${name}/${String(row.id)}`;
    navigate(path, { state: { listReturn: internalDestination(location.pathname + location.search + location.hash) } });
  };
  const handleEnter = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== 'Enter' || !selectedRows.length || isTextEntry(event.target)) return;
    if (event.target instanceof Element && event.target.closest('a,button,[role="button"]')) return;
    event.preventDefault();
    openDetail(selectedRows[0]!);
  };
  const onRow = useRowInteractions({
    selection: {
      ...props.selection,
      change: (keys, rows) => {
        if (!props.placeholder) setSelected(keys, rows);
      },
    },
    rows: currentSelectionRows,
    open: openDetail,
  });
  const expansion = useMatchedExpansion(configured, reverseLookup && Boolean(state.params.productCodes));
  const layout = useColumnLayout(expansion.columns, columnPrefs, state);
  const expandable = props.expandable ?? expansion.expandable;
  const skeletonExpandable = expandable
    ? { ...expandable, expandedRowKeys: [], onExpand: () => undefined, expandIcon: () => null }
    : undefined;
  const skeletonColumns = useMemo(
    () =>
      skeleton
        ? layout.columns.map((column) => ({
            ...column,
            render: skeletonCell,
            // Keep the header keys/widths for an identical layout, but never persist a resize or sort.
            onHeaderCell: (headerColumn: unknown): ResizeHeaderProps => {
              const props = (column.onHeaderCell?.(headerColumn as never) ?? {}) as ResizeHeaderProps;
              return { ...props, resize: undefined, resetWidth: undefined, sort: undefined };
            },
          }))
        : layout.columns,
    [skeleton, layout.columns],
  );
  const skeletonData = useMemo(
    () => Array.from({ length: SKELETON_ROWS }, (_, index) => ({ id: `__skeleton-${index}` }) as unknown as Row),
    [],
  );
  const resultTitle = data.matchedTotals
    ? `查询结果 · ${data.matchedTotals.documentCount} 单 · ${data.matchedTotals.lineCount} 行 · ${data.matchedTotals.packages} 包 · ${tonnes(data.matchedTotals.weightGrams)} 吨`
    : `查询结果 · ${data.total} 条`;
  return (
    <div
      ref={layout.root}
      data-table-resize-root
      aria-busy={skeleton ? true : props.refreshing}
      onKeyDown={handleEnter}
      tabIndex={-1}
      role={skeleton ? 'status' : undefined}
      aria-label={skeleton ? listFeedback.loading : undefined}
      data-testid={skeleton ? 'list-skeleton' : `${name}-table-shell`}
      style={skeleton ? { pointerEvents: 'none' } : undefined}
    >
      {skeleton && <span className="wms-loading-visually-hidden">{listFeedback.loading}</span>}
      <ResizeEnabled value={layout.canResize}>
        <ProTable<Row>
            rowKey="id"
            columns={skeletonColumns}
            components={{ header: { cell: ResizeHeader } }}
            tableLayout="fixed"
            expandable={skeleton ? skeletonExpandable : expandable}
            dataSource={skeleton ? skeletonData : data.items}
            summary={
              skeleton || !props.tableSummary
                ? undefined
                : (rows) =>
                    renderTableSummary({
                      columns: layout.columns,
                      preferences: columnPrefs.value,
                      cells: props.tableSummary!(rows),
                      expandable: props.expandable !== undefined,
                      containerWidth: layout.containerWidth,
                    })
            }
            search={false}
            sortDirections={['ascend', 'descend', null]}
            headerTitle={
              skeleton ? (
                <Skeleton.Input active size="small" style={{ width: 180, minWidth: 0, height: 16 }} />
              ) : props.tableLabels ? (
                <span className="business-list-title-group"><span>{resultTitle}</span>{props.tableLabels.titleSuffix}</span>
              ) : (
                resultTitle
              )
            }
            loading={false}
            size="middle"
            options={
              skeleton
                ? false
                : {
                    density: false,
                    fullScreen: false,
                    reload: () => {
                      props.reload();
                    },
                    setting: {
                      draggable: true,
                      checkedReset: false,
                      extra: <ColumnReset resetWidths={columnPrefs.resetWidths} resetAll={columnPrefs.resetAll} />,
                    },
                  }
            }
            columnsState={skeleton ? { value: columnPrefs.state.value, onChange: () => undefined } : columnPrefs.state}
            toolBarRender={skeleton ? () => skeletonToolbar(props.exportInHeader) : () => [
              <span
                key="refresh"
                className="business-list-toolbar-slot"
                style={{ width: token.controlHeightSM }}
                role={props.refreshing ? 'status' : undefined}
                aria-label={props.refreshing ? listFeedback.refreshing : undefined}
              >
                <Spin size="small" spinning={props.refreshing} />
              </span>,
              ...(selected.length > 0 && reverseLookup
                ? [
                    <BatchReverseActions
                      key="batch-reverse"
                      kind={lifecycleKind!}
                      refreshing={props.refreshing}
                      rows={batchRows}
                      excluded={Object.values(props.selection.rows)
                        .filter((row) => !row.eligible)
                        .map((row) => ({
                          id: String(row.id),
                          number: row.number ?? '',
                          reason: row.exclusionReason ?? '',
                        }))}
                      selectedCount={selected.length}
                      onClear={() => setSelected([])}
                    />,
                  ]
                : []),
              ...(!props.exportInHeader ? [<ListExportPanel key="export" {...props} />] : []),
            ]}
            scroll={{ x: layout.width, y: 480, scrollToFirstRowOnChange: false }}
            locale={{ emptyText: skeleton ? ' ' : (props.emptyText ?? LIST_EMPTY_TEXT) }}
            rowSelection={
              skeleton
                ? {
                    selectedRowKeys: [],
                    onChange: () => undefined,
                    getCheckboxProps: () => ({ disabled: true }),
                    columnWidth: COLUMN_WIDTH.selection,
                  }
                : {
                    alwaysShowAlert: true,
                    selectedRowKeys: selected,
                    onChange: (keys) => {
                      if (!props.placeholder) setSelected(keys, currentSelectionRows);
                    },
                    getCheckboxProps: () => ({ disabled: props.placeholder }),
                    preserveSelectedRowKeys: true,
                    columnWidth: COLUMN_WIDTH.selection,
                    renderCell: (_checked, _row, _index, node) => (
                      <span onClick={(event) => event.stopPropagation()} onDoubleClick={(event) => event.stopPropagation()}>
                        {node}
                      </span>
                    ),
                  }
            }
            tableAlertRender={() => <span role="status">{props.tableLabels?.selection(selected.length) ?? `已选择 ${selected.length} 条；变更筛选将清空选择`}</span>}
            tableAlertOptionRender={() => (
              <Button type="link" onClick={() => setSelected([])}>
                清空选择
              </Button>
            )}
            onRow={
              skeleton
                ? undefined
                : props.rowHref
                  ? (row) => ({
                      onClick: (event) => {
                        if (
                          props.placeholder ||
                          (event.target as HTMLElement).closest('a,button,input,[role="checkbox"]')
                        )
                          return;
                        const href = props.rowHref?.(row);
                        if (href) navigate(href);
                      },
                    })
                  : onRow
            }
            pagination={
              skeleton
                ? false
                : {
                    current: Number(state.params.page),
                    pageSize: Number(state.params.pageSize),
                    total: data.total,
                    showSizeChanger: true,
                    pageSizeOptions: WEB_LIST_PAGE_SIZES.map(String),
                    showTotal: (total) => `共 ${total} 条`,
                  }
            }
            onChange={skeleton ? undefined : tableChange<Row>(state, layout.root)}
        />
      </ResizeEnabled>
    </div>
  );
}
