import type { ReactElement, ReactNode } from 'react';
import { cloneElement, isValidElement, StrictMode } from 'react';
import { App as AntApp, ConfigProvider, Result, Button } from 'antd';
import zhCN from 'antd/locale/zh_CN';
import { MenuFoldOutlined, MenuUnfoldOutlined } from '@ant-design/icons';
import { QueryClient, QueryCache, MutationCache, QueryClientProvider } from '@tanstack/react-query';
import { ErrorBoundary } from 'react-error-boundary';
import type { RunTimeLayoutConfig } from '@umijs/max';
import { Link } from '@umijs/max';
import { authKeys } from './features/auth/keys';
import { ApiError } from './api/client';
import { AccountMenu } from './features/identity/account-menu';
import './styles.css';
import { StocktakeMenuLabel } from './features/stocktake/menu-badge';
import {
  POPUP_TITLE_SUFFIX,
  SidebarMenuHost,
  sidebarMenuDataRender,
  withSidebarItemIcon,
} from './components/sidebar-menu';
import { RouteBreadcrumbs } from './components/app-header/breadcrumbs';
import { HeaderMessageLink } from './components/app-header';
import { EnvironmentChip } from './features/shell/environment-chip';
import { shellCopy } from './features/shell/copy';
import { SidebarScrollHint } from './features/shell/sidebar-scroll-hint';
import { AppContent } from './components/app-shell';
import { DesignTokenVariables } from './components/app-shell/design-token-variables';
import { ErrorNotifications } from './components/ErrorNotifications';
import { ERROR_MAX_VISIBLE } from './text';
import { UnsavedNavigation } from './components/form-protection/UnsavedNavigation';
import { RepeatKeyGuard } from './components/form-protection/RepeatKeyGuard';
import { workbenchKeys } from './features/workbench/keys';
import { analysisKeys } from './features/analysis/queries';
import { T1_THEME_TOKENS } from './theme/design-tokens';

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
          <DesignTokenVariables />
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

function Brand() {
  return (
    <Link to="/" className="pro-brand" aria-label="茂智腈纶仓">
      <span className="pro-brand-mark">M</span>
      <span>
        <strong>茂智腈纶仓</strong>
        <small>Maozhi Acrylic Fiber WMS</small>
      </span>
    </Link>
  );
}

/** `/stock` 是 `/stock/query` 的前缀；库存组按 pathname 精确/最近匹配，避免双高亮。 */
function stockMenuSelection(pathname: string): string | undefined {
  if (pathname === '/stock') return '/stock';
  if (pathname === '/stock/query') return '/stock/query';
  if (pathname === '/stock/as-of') return '/stock/as-of';
  return undefined;
}

function menuDomWithSelection(dom: ReactNode, pathname: string): ReactNode {
  const selected = stockMenuSelection(pathname);
  if (!selected || !isValidElement(dom)) return dom;
  return cloneElement(dom as ReactElement<{ selectedKeys?: string[] }>, { selectedKeys: [selected] });
}

export const layout: RunTimeLayoutConfig = () => ({
  layout: 'mix',
  splitMenus: false,
  fixSiderbar: true,
  fixedHeader: true,
  siderWidth: 208,
  contentStyle: { padding: 0 },
  token: {
    header: {
      heightLayoutHeader: 48,
      colorBgHeader: T1_THEME_TOKENS.colorBgContainer,
      colorBgScrollHeader: T1_THEME_TOKENS.colorBgContainer,
    },
  },
  childrenRender: (children) => <AppContent>{children}</AppContent>,
  title: '茂智腈纶仓',
  headerTitleRender: () => <Brand />,
  // 品牌只由官方 headerTitleRender 渲染；menuHeaderRender 是移动端/侧栏入口，置 false 关闭侧栏品牌。
  menuHeaderRender: false,
  headerContentRender: () => <RouteBreadcrumbs />,
  actionsRender: () => [<EnvironmentChip key="environment" />, <HeaderMessageLink key="messages" />],
  avatarProps: { render: () => <AccountMenu /> },
  menu: { locale: false, autoClose: false },
  menuDataRender: sidebarMenuDataRender,
  menuItemRender: (item, dom, props) => {
    if (String(item.key ?? '').endsWith(POPUP_TITLE_SUFFIX)) return <span className="sidebar-popup-title">{item.name}</span>;
    const itemDom = withSidebarItemIcon(dom, item.icon);
    return item.path ? (
      <Link to={item.path} aria-label={props?.collapsed ? item.name : undefined}>
        {item.path === '/stocktakes' ? (
          <StocktakeMenuLabel collapsed={props?.collapsed}>{itemDom}</StocktakeMenuLabel>
        ) : (
          itemDom
        )}
      </Link>
    ) : (
      dom
    );
  },
  subMenuItemRender: (item, dom, menuProps) => (
    <span className="sidebar-group-title">
      {dom}
      {menuProps?.collapsed && <span className="sidebar-group-a11y">{item.name}</span>}
    </span>
  ),
  menuContentRender: (props, dom) => (
    <SidebarMenuHost collapsed={props.collapsed} onCollapse={props.onCollapse}>
      {menuDomWithSelection(dom, window.location.pathname)}
    </SidebarMenuHost>
  ),
  collapsedButtonRender: false,
  // The footer keeps the collapse control plus a lightweight scroll hint (P22). The environment
  // moved to the topbar (WEB_SHELL_REVIEW §5.6/§6.1).
  menuFooterRender: (props) => (
    <div className="sidebar-footer-row">
      <button
        type="button"
        className="sidebar-collapse-control"
        aria-label={props?.collapsed ? shellCopy.expand : shellCopy.collapse}
        onClick={() => props?.onCollapse?.(!props?.collapsed)}
      >
        {props?.collapsed ? <MenuUnfoldOutlined aria-hidden /> : <MenuFoldOutlined aria-hidden />}
        {!props?.collapsed && <span>{shellCopy.collapse}</span>}
      </button>
      <SidebarScrollHint collapsed={props?.collapsed} />
    </div>
  ),
  footerRender: () => <div className="pro-footer">茂智云仓 · 腈纶仓储管理系统 · Maozhi Acrylic Fiber WMS</div>,
});
