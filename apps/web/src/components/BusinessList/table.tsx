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
import { useEffect, useMemo, useRef, type Key, type KeyboardEvent } from 'react';
import { Button, Skeleton, Spin, theme } from 'antd';
import { ProTable } from '@ant-design/pro-components';
import { useLocation, useNavigate } from '@umijs/max';
import { BatchReverseActions, type BatchRow } from './batch-actions';
import type { ListSelectionRow } from './use-list-selection';
import { documentNumber, isEligible, exclusionReason, isInteractiveTarget, isTextEntry } from './table-helpers';
import { useRowInteractions } from './use-row-interactions';
import { tableMinRowsFor, useTableBodyHeight } from './use-table-height';
import { tableChange } from './table-change';
import { internalDestination, outboundDetailPath } from '../../features/outbound/list-route';
import { listFeedback } from './list-feedback';
import { renderTableSummary } from './table-summary';
import { ColumnSettingButton, ReloadButton } from './accessible-toolbar';
import '../loading/style.css';

const SKELETON_ROWS = 6;

/** P8-L：按列表 URL（含筛选/页码）记住表内滚动位置，从详情/预览返回时恢复。 */
const scrollMemory = new Map<string, number>();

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
  const scrollKey = location.pathname + location.search;
  const restored = useRef('');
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
  // P8-L 两页把批量栏原地替换结果条；其他列表保持原有常驻批量提示行。
  const resultBar = Boolean(props.tableLabels);
  const lifecycleKind = reverseLookup ? name : null;
  const selectedRows = useMemo(
    () => data.items.filter((row) => selected.includes(row.id)),
    [data.items, selected],
  );
  const currentSelectionRows: ListSelectionRow[] = useMemo(
    () =>
      data.items.map((row) => ({
        id: row.id,
        number: documentNumber(name, row),
        eligible: isEligible(name, row),
        exclusionReason: exclusionReason(name, row),
      })),
    [data.items, name],
  );
  const selectionRows = props.selection.rows;
  const batchRows: BatchRow[] = useMemo(
    () =>
      Object.values(selectionRows)
        .filter((row) => selected.some((id) => String(id) === String(row.id)) && row.eligible)
        .map((row) => ({ id: String(row.id), number: row.number ?? String(row.id) })),
    [selectionRows, selected],
  );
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
    preview: props.preview ? (row) => props.preview?.(row) : undefined,
  });
  const expansion = useMatchedExpansion(configured, reverseLookup && Boolean(state.params.productCodes));
  const layout = useColumnLayout(expansion.columns, columnPrefs, state);
  // R2/U-10：表体高度按真实可用高度（视口底边 − 表体顶边 − 分页/合计实际占高 − 底部边距）动态取整完整行。
  const bodyHeight = useTableBodyHeight(layout.root, skeleton ? 0 : data.items.length, tableMinRowsFor(name));
  useEffect(() => {
    if (skeleton) return;
    const root = layout.root.current;
    if (!root) return;
    const timers: ReturnType<typeof setTimeout>[] = [];
    // 从详情/预览返回时 ProTable 可能重建表体，分几次恢复同一个滚动位置。
    if (restored.current !== scrollKey) {
      const stored = Number(sessionStorage.getItem(`wms:list-scroll:${scrollKey}`) ?? '');
      const top = Math.max(scrollMemory.get(scrollKey) ?? 0, Number.isFinite(stored) ? stored : 0);
      if (top) {
        const apply = () => {
          const node = root?.querySelector<HTMLElement>('.ant-table-body');
          if (node) node.scrollTop = top;
        };
        apply();
        for (const delay of [0, 80, 240, 600])
          timers.push(
            setTimeout(() => {
              apply();
              restored.current = scrollKey;
            }, delay),
          );
      } else restored.current = scrollKey;
    }
    // 捕获阶段监听：ProTable 重建表体后仍能记录当前 .ant-table-body 的滚动位置。
    const remember = () => {
      const node = root.querySelector<HTMLElement>('.ant-table-body');
      if (node) scrollMemory.set(scrollKey, node.scrollTop);
    };
    root.addEventListener('scroll', remember, true);
    return () => {
      remember();
      root.removeEventListener('scroll', remember, true);
      timers.forEach(clearTimeout);
    };
  }, [skeleton, scrollKey, layout.root, data.items.length]);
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
  const selectedLabel = `已选 ${selected.length} 条`;
  const title = useMemo(
    () =>
      resultBar && selected.length ? (
        <span className="business-list-title-group business-list-selection-title">
          <span>{selectedLabel}</span>
          <span className="business-list-selection-hint">切换筛选将清空选择</span>
          {props.tableLabels?.summary}
          {props.tableLabels?.titleSuffix}
        </span>
      ) : (
        <span className="business-list-title-group">
          <span>{resultTitle}</span>
          {props.tableLabels?.summary}
          {props.tableLabels?.titleSuffix}
        </span>
      ),
    [resultBar, selected.length, selectedLabel, resultTitle, props.tableLabels],
  );
  return (
    <div
      ref={layout.root}
      data-table-resize-root
      aria-busy={skeleton ? true : props.refreshing}
      onKeyDown={handleEnter}
      onDoubleClick={(event) => {
        if (!props.preview || skeleton || props.placeholder) return;
        if (isInteractiveTarget(event.target)) return;
        const element = event.target instanceof Element ? event.target.closest('tr[data-row-key]') : null;
        const id = element?.getAttribute('data-row-key');
        const row = id == null ? undefined : data.items.find((item) => String(item.id) === id);
        if (row) props.preview(row);
      }}
      tabIndex={-1}
      role={skeleton ? 'status' : undefined}
      aria-label={skeleton ? listFeedback.loading : undefined}
      data-testid={skeleton ? 'list-skeleton' : `${name}-table-shell`}
      data-table-body-height={bodyHeight}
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
                title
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
                    // F03-01：刷新/列设置改由真实 button 触发（中文可访问名、键盘可达），不再使用 ProTable 内置 span 图标。
                    reload: false,
                    setting: {
                      draggable: true,
                      checkedReset: false,
                      extra: (
                        <>
                          <ColumnReset resetWidths={columnPrefs.resetWidths} resetAll={columnPrefs.resetAll} />
                          {props.columnSettingExtra}
                        </>
                      ),
                      children: <ColumnSettingButton testId={`${name}-column-setting`} />,
                    },
                  }
            }
            optionsRender={(_, defaultDom) => [
              <ReloadButton key="accessible-reload" testId={`${name}-refresh`} onClick={() => props.reload()} />,
              ...defaultDom,
            ]}
            columnsState={skeleton ? { value: columnPrefs.state.value, onChange: () => undefined } : columnPrefs.state}
            toolBarRender={
              skeleton
                ? () => skeletonToolbar(props.exportInHeader)
                : () => [
                    <span
                      key="refresh"
                      className="business-list-toolbar-slot"
                      style={{ width: token.controlHeightSM }}
                      role={props.refreshing ? 'status' : undefined}
                      aria-label={props.refreshing ? listFeedback.refreshing : undefined}
                    >
                      <Spin size="small" spinning={props.refreshing} />
                    </span>,
                    ...(props.resultToolbarExtra
                      ? [
                          <span key="result-toolbar-extra" className="business-list-toolbar-slot">
                            {props.resultToolbarExtra}
                          </span>,
                        ]
                      : []),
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
                    ...(!props.exportInHeader
                      ? [
                          <ListExportPanel
                            key="export"
                            {...props}
                            label={resultBar && selected.length > 0 ? '批量导出' : undefined}
                          />,
                        ]
                      : []),
                  ]
            }
            scroll={{ x: layout.width, y: bodyHeight, scrollToFirstRowOnChange: false }}
            locale={{ emptyText: skeleton ? ' ' : (props.emptyText ?? LIST_EMPTY_TEXT) }}
            rowSelection={
              skeleton
                ? {
                    selectedRowKeys: [],
                    onChange: () => undefined,
                    getCheckboxProps: () => ({ disabled: true }),
                    columnWidth: COLUMN_WIDTH.selection,
                  }
                : props.disableSelection
                  ? undefined
                : {
                    selectedRowKeys: selected,
                    onChange: (keys) => {
                      if (!props.placeholder) setSelected(keys, currentSelectionRows);
                    },
                    getCheckboxProps: () => ({ disabled: props.placeholder }),
                    preserveSelectedRowKeys: true,
                    columnWidth: COLUMN_WIDTH.selection,
                    // F19：非 resultBar 列表常驻选择提示条（0 条也占位），首次勾选/取消不再推挤表体；
                    // resultBar 列表由固定高度结果栏承载选择态，不渲染该提示条。
                    alwaysShowAlert: !resultBar && !props.hideEmptySelectionAlert,
                    renderCell: (_checked, _row, _index, node) => (
                      <span onClick={(event) => event.stopPropagation()} onDoubleClick={(event) => event.stopPropagation()}>
                        {node}
                      </span>
                    ),
                  }
            }
            {...(resultBar || props.hideEmptySelectionAlert
              ? { tableAlertRender: false, tableAlertOptionRender: false }
              : {
                  tableAlertRender: () => (
                    <span role="status">{`已选择 ${selected.length} 条；${props.selectionHint ?? '变更筛选将清空选择'}`}</span>
                  ),
                  tableAlertOptionRender: () => (
                    <Button type="link" onClick={() => setSelected([])}>
                      清空选择
                    </Button>
                  ),
                })}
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
                      onDoubleClick: (event) => {
                        if (
                          props.placeholder ||
                          !props.preview ||
                          (event.target as HTMLElement).closest('a,button,input,[role="checkbox"]')
                        )
                          return;
                        props.preview(row);
                      },
                      onKeyDown: (event) => {
                        if (event.key !== ' ' || !props.preview) return;
                        if (event.target instanceof Element && event.target.closest('a,button,input,[role="checkbox"]'))
                          return;
                        event.preventDefault();
                        props.preview(row);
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
