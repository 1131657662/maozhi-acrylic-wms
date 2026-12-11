import { Navigate, useLocation } from '@umijs/max';

/**
 * P11：单据编号配置从独立侧栏项迁入业务配置第三页签。
 * 旧地址保留为隐藏重定向路由，不 404、不渲染第二份页面；编号规则本身只读。
 */
export default function DocumentNumberingPage() {
  const { hash } = useLocation();
  return <Navigate to={`/configuration?tab=numbering${hash}`} replace />;
}
