import { Link, matchPath, useLocation } from '@umijs/max';
import routes from '../../../config/routes';
import { ListBackLink } from '../BusinessList/navigation';

const home = routes.find((route) => route.path === '/')!;
const documentParents = new Map([
  ['/inbound/:id', '/inbound'],
  ['/outbound/:id', '/outbound'],
]);

/** Route-driven breadcrumbs rendered inside the official ProLayout mix header (VISUAL_SPEC「内容区顶栏」). */
export function RouteBreadcrumbs() {
  const { pathname } = useLocation();
  const current = routes.find((route) => matchPath(route.path, pathname));
  if (!current?.name) return null;
  const listPath = documentParents.get(current.path);
  const list = listPath && routes.find((route) => route.path === listPath);
  const reportGroup = current.path.startsWith('/reports/');
  return (
    <nav className="app-header-breadcrumbs" aria-label="面包屑">
      {current !== home && (
        <>
          {list ? (
            <ListBackLink fallback={list.path}>{list.name}</ListBackLink>
          ) : (
            <Link to={home.path}>{home.name}</Link>
          )}
          <span aria-hidden="true">›</span>
          {reportGroup && (
            <>
              <span>报表分析</span>
              <span aria-hidden="true">›</span>
            </>
          )}
        </>
      )}
      <span aria-current="page">{current.name}</span>
    </nav>
  );
}
