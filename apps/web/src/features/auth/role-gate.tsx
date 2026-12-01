import type { ReactNode } from 'react';
import { useSession } from './use-session';

/**
 * 基础多用户（041）：只有管理员（admin）与仓管员（operator）两种角色。
 * 页面级的「隐藏/展示」只用于少走一步；真正的拦截在 API（403 ROLE_NOT_ALLOWED）与路由守卫上。
 */
export function useIsAdmin(): boolean {
  return useSession().data?.role === 'admin';
}

/**
 * 仅管理员可见的操作入口。仓库员登录后不渲染撤销、更正、基础资料写、关账、账号等按钮，
 * 避免点了才看到 403。页面本身由 AuthGate 保证会话已就绪，因此这里按已加载的会话判断。
 */
export function AdminOnly({ children }: { children: ReactNode }) {
  return useIsAdmin() ? <>{children}</> : null;
}
