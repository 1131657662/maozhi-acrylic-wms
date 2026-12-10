import { Navigate, useLocation } from '@umijs/max';

/**
 * P9：月度汇总由收发存汇总取代。
 * 旧链接（工作台趋势、看板下钻、报表内部链接、书签）原样保留筛选参数与 hash，
 * 只做前端重定向，不渲染第二张月度页、不请求旧 report-monthly 接口。
 */
export default function Page() {
  const { search, hash } = useLocation();
  return <Navigate to={`/reports/stock-summary${search}${hash}`} replace />;
}
