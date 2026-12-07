import { Navigate, useLocation } from '@umijs/max';
import { StockOverviewPage } from './overview-page';

/** `/stock` 只显示概览；带任意业务参数的旧链接以 replace 转到查询页并保留条件。 */
export function StockPage() {
  const location = useLocation();
  if (location.search && location.search !== '?')
    return <Navigate to={`/stock/query${location.search}${location.hash}`} replace />;
  return <StockOverviewPage />;
}
