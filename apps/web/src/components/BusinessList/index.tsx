import { WEB_LIST_DEFAULT_PAGE_SIZE } from '@wms/contracts';
import type { Key, ReactNode } from 'react';
import { theme } from 'antd';
import { ListExportPanel } from './list-export';
import { BusinessListFilterContent } from './filter-content';
import { BusinessListFrame } from './frame';
import { DefaultViewBar, DefaultViewNotice } from './default-view-bar';
import type { BusinessListConfig } from './config';
import { BusinessListResults } from './results-content';
import type { ListData } from './table';
import type { ListState } from './use-list-state';
import { useDefaultViewValidity } from './use-default-view-validity';
import { useListSelection } from './use-list-selection';
import { useListColumns } from './use-list-columns';
import { useListViews } from './use-list-views';
import type { ListTableSummary } from './table-summary';
import type { TableProps } from 'antd';
import { useSession } from '../../features/auth/use-session';
import './style.css';

interface Props<Row> {
  config: BusinessListConfig<Row>;
  state: ListState;
  query: {
    data?: ListData<Row>;
    error: Error | null;
    isPending: boolean;
    isFetching: boolean;
    isPlaceholderData?: boolean;
    refetch: () => unknown;
  };
  filters: ReactNode | ((views: ReturnType<typeof useListViews>) => ReactNode);
  children?: ReactNode;
  summary?: ReactNode;
  tableSummary?: ListTableSummary<Row>;
  expandable?: TableProps<Row>['expandable'];
  beforeResults?: ReactNode;
  resultView?: ReactNode;
}

function listScopeKey(state: ListState): string {
  const { page: _page, pageSize: _size, sortBy: _sort, direction: _direction, ...scope } = state.params;
  return JSON.stringify(Object.fromEntries(Object.entries(scope).sort(([a], [b]) => a.localeCompare(b))));
}

export function BusinessList<Row extends { id: Key }>(props: Props<Row>) {
  const { config, state, query } = props,
    { data: session } = useSession(),
    { token } = theme.useToken(),
    identity = session?.username ?? 'anonymous',
    scopeKey = listScopeKey(state),
    selection = useListSelection(scopeKey, query.data?.rowTokens),
    // P10：默认视图的列作为显示覆盖在首屏即生效（不写列偏好），无「先本地列再闪成视图列」。
    columns = useListColumns(config.name, config.columns, identity, state.defaultView?.columns),
    views = useListViews({ kind: config.name, identity, state, columns: columns.read, applyColumns: columns.apply }),
    notice = useDefaultViewValidity(state) ?? state.entryNotice,
    // 顶部条名称取实时默认名（重命名后立即更新）；无默认名时不渲染，避免出现空条/旧名。
    defaultBar = state.defaultActive && views.defaultName ? (
      <>
        <DefaultViewBar name={views.defaultName} viewAll={state.viewAll} />
        {notice && <DefaultViewNotice text={notice} />}
      </>
    ) : notice ? (
      <DefaultViewNotice text={notice} />
    ) : null,
    exportAction = config.exportInHeader ? (
      <ListExportPanel
        name={config.name}
        state={state}
        data={query.data ?? { items: [], total: 0, page: 1, pageSize: WEB_LIST_DEFAULT_PAGE_SIZE }}
        refreshing={query.isFetching || Boolean(query.error)}
        placeholder={query.isPlaceholderData ?? false}
        reload={query.refetch}
        selection={selection}
        columnPrefs={columns}
        onOpen={config.onExportOpen}
      />
    ) : (
      config.extra
    );

  return (
    <BusinessListFrame
      config={config}
      token={token}
      exportAction={exportAction}
      defaultBar={defaultBar}
      beforeResults={props.beforeResults}
      filters={typeof props.filters === 'function' ? props.filters(views) : (
        <BusinessListFilterContent
          identity={identity}
          scopeKey={scopeKey}
          design={config.designShell && config.designViewToolbar}
          model={views}
          state={state}
        >
          {props.filters}
        </BusinessListFilterContent>
      )}
      results={
        <BusinessListResults
          name={config.name}
          rowHref={config.rowHref}
          exportInHeader={config.exportInHeader}
          resultCardTitle={config.resultCardTitle}
          tableLabels={config.tableLabels}
          preview={config.preview}
          emptyText={config.emptyText}
          query={query}
          state={state}
          selection={selection}
          columns={columns}
          summary={props.summary}
          tableSummary={props.tableSummary}
          expandable={props.expandable}
          resultView={props.resultView}
        >
          {props.children}
        </BusinessListResults>
      }
    />
  );
}
