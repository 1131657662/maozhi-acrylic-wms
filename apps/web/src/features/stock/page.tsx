import { Navigate, useLocation } from '@umijs/max';
import { StockOverviewPage } from './overview-page';

/**
 * `/stock` 只显示概览；带任意业务参数的旧链接以 replace 转到查询页并保留条件。
 * P17：`view=owner|warehouse` 属于概览自身的视角，不算业务参数，不触发跳转。
 */
export function StockPage() {
  const location = useLocation();
  const params = new URLSearchParams(location.search);
  params.delete('view');
  const rest = params.toString();
  if (rest) return <Navigate to={`/stock/query?${rest}${location.hash}`} replace />;
  return <StockOverviewPage />;
}
