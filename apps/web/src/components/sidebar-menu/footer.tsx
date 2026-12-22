import { MenuFoldOutlined, MenuUnfoldOutlined } from '@ant-design/icons';
import { useSession } from '../../features/auth/use-session';
import { shellCopy } from '../../features/shell/copy';
import { SidebarScrollHint } from '../../features/shell/sidebar-scroll-hint';
import { rememberExplicitCollapse } from './collapse-preference';

interface Props {
  collapsed?: boolean;
  onCollapse?: (collapsed: boolean) => void;
}

/**
 * P22 侧栏底部折叠控件 + 轻量滚动提示（环境标识已移至顶栏）。
 * R2-W1A-narrow：点击只记「用户显式偏好」；≤1280 的自动折叠不写偏好（见 collapse-preference.ts）。
 */
export function SidebarFooterControls({ collapsed, onCollapse }: Props) {
  const { data: session } = useSession();
  const next = !collapsed;
  return (
    <div className="sidebar-footer-row">
      <button
        type="button"
        className="sidebar-collapse-control"
        aria-label={collapsed ? shellCopy.expand : shellCopy.collapse}
        onClick={() => {
          rememberExplicitCollapse(session?.username, next);
          onCollapse?.(next);
        }}
      >
        {collapsed ? <MenuUnfoldOutlined aria-hidden /> : <MenuFoldOutlined aria-hidden />}
        {!collapsed && <span>{shellCopy.collapse}</span>}
      </button>
      <SidebarScrollHint collapsed={collapsed} />
    </div>
  );
}
