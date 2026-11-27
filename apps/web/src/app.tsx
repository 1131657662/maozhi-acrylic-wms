import type { ReactNode } from 'react';
import { StrictMode } from 'react';
import { App as AntApp, ConfigProvider, Result, Button } from 'antd';
import zhCN from 'antd/locale/zh_CN';
import { QueryClient, QueryCache, MutationCache, QueryClientProvider } from '@tanstack/react-query';
import { ErrorBoundary } from 'react-error-boundary';
import type { RunTimeLayoutConfig } from '@umijs/max';
import { Link } from '@umijs/max';
import { authKeys } from './features/auth/keys';
import { ApiError } from './api/client';
import { identityCopy } from './features/identity/copy';
import './styles.css';
import { StocktakeMenuLabel } from './features/stocktake/menu-badge';
import { SidebarMenuHost, sidebarMenuDataRender } from './components/sidebar-menu';
import { ErrorNotifications } from './components/ErrorNotifications';
import { ERROR_MAX_VISIBLE } from './text';
import { UnsavedNavigation } from './components/form-protection/UnsavedNavigation';
import { RepeatKeyGuard } from './components/form-protection/RepeatKeyGuard';
import { workbenchKeys } from './features/workbench/keys';
import { analysisKeys } from './features/analysis/queries';
import { T1_THEME_TOKENS } from './theme/design-tokens';
import { ContentLayout } from './components/content-header';

const client = new QueryClient({
  mutationCache: new MutationCache({
    onSettled: (_data, _error, _variables, _result, mutation) => {
      if (mutation.options.meta?.skipWorkbenchRefresh) return;
      void client.invalidateQueries({ queryKey: workbenchKeys._def });
      void client.invalidateQueries({ queryKey: analysisKeys._def });
    },
  }),
  defaultOptions: { queries: { retry: 1 }, mutations: { networkMode: 'always', retry: false } },
  queryCache: new QueryCache({
    onError: (error) => {
      if (error instanceof ApiError && error.status === 401) client.setQueryData(authKeys.session.queryKey, null);
    },
  }),
});

export function rootContainer(container: ReactNode) {
  return (
    <StrictMode>
      <ErrorBoundary
        fallbackRender={({ resetErrorBoundary }) => (
          <Result status="error" title="页面加载失败" extra={<Button onClick={resetErrorBoundary}>重试</Button>} />
        )}
      >
        <ConfigProvider
          locale={zhCN}
          theme={{
            cssVar: { prefix: 'wms', key: 't1-theme' },
            token: {
              ...T1_THEME_TOKENS,
              borderRadius: 8,
              fontFamily: 'Inter, Microsoft YaHei, sans-serif',
            },
          }}
        >
          <AntApp notification={{ maxCount: ERROR_MAX_VISIBLE }} message={{ maxCount: ERROR_MAX_VISIBLE }}>
            <ErrorNotifications />
            <QueryClientProvider client={client}>
              <UnsavedNavigation />
              <RepeatKeyGuard />
              {container}
            </QueryClientProvider>
          </AntApp>
        </ConfigProvider>
      </ErrorBoundary>
    </StrictMode>
  );
}

export const layout: RunTimeLayoutConfig = () => ({
  siderWidth: 208,
  contentStyle: { padding: 0 },
  childrenRender: (children) => <ContentLayout>{children}</ContentLayout>,
  title: '茂智腈纶仓',
  menuHeaderRender: (_, __, props) => (
    <Link to="/" className="pro-brand" aria-label="茂智腈纶仓">
      <span className="pro-brand-mark">M</span>
      {!props?.collapsed && (
        <span>
          <strong>茂智腈纶仓</strong>
          <small>Maozhi Acrylic Fiber WMS</small>
        </span>
      )}
    </Link>
  ),
  menu: { locale: false, autoClose: false },
  menuDataRender: sidebarMenuDataRender,
  menuItemRender: (item, dom, props) =>
    item.path ? (
      <Link to={item.path} aria-label={props?.collapsed ? item.name : undefined}>
        {item.path === '/stocktakes' ? (
          <StocktakeMenuLabel collapsed={props?.collapsed}>{dom}</StocktakeMenuLabel>
        ) : (
          dom
        )}
      </Link>
    ) : (
      dom
    ),
  subMenuItemRender: (_, dom) => <span className="sidebar-group-title">{dom}</span>,
  menuContentRender: (props, dom) => <SidebarMenuHost collapsed={props.collapsed}>{dom}</SidebarMenuHost>,
  menuFooterRender: () => <span className="environment-label">{identityCopy.environment}</span>,
  footerRender: () => <div className="pro-footer">茂智云仓 · 腈纶仓储管理系统 · Maozhi Acrylic Fiber WMS</div>,
});
