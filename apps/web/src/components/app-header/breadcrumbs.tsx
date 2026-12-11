import { Link, matchPath, useLocation } from '@umijs/max';
import routes from '../../../config/routes';
import { sidebarGroupForPathname } from '../../features/shell/sidebar-groups';
import { ListBackLink } from '../BusinessList/navigation';

const home = routes.find((route) => route.path === '/')!;
const documentParents = new Map([
  ['/inbound/:id', '/inbound'],
  ['/outbound/:id', '/outbound'],
  ['/stock/warehouses/:code', '/stock/query'],
  ['/stock/products/:code', '/stock/query'],
  ['/stocktakes/:id', '/stocktakes'],
  ['/cycle-counts/:id', '/cycle-counts'],
  ['/statements/:id', '/statements'],
]);

/**
 * Route-driven breadcrumbs inside the official ProLayout mix header (WEB_SHELL_REVIEW §6.2):
 * 工作台 › 业务组 › 当前页, with the list link kept on detail pages. The group comes from the same
 * SIDEBAR_GROUPS mapping as the sider.
 */
export function RouteBreadcrumbs() {
  const { pathname } = useLocation();
  const current = routes.find((route) => matchPath(route.path, pathname));
  if (!current?.name) return null;
  const listPath = documentParents.get(current.path);
  const list = listPath && routes.find((route) => route.path === listPath);
  const group = sidebarGroupForPathname(pathname);
  return (
    <nav className="app-header-breadcrumbs" aria-label="面包屑">
      {current !== home && (
        <>
          <Link to={home.path}>{home.name}</Link>
          {group && (
            <>
              <span aria-hidden="true">›</span>
              <span className="app-header-group">{group.name}</span>
            </>
          )}
          <span aria-hidden="true">›</span>
          {list && (
            <>
              <ListBackLink fallback={list.path}>{list.name}</ListBackLink>
              <span aria-hidden="true">›</span>
            </>
          )}
        </>
      )}
      <span aria-current="page">{current.name}</span>
    </nav>
  );
}
