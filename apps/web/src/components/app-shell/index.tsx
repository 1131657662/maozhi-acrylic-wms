import type { CSSProperties, ReactNode } from 'react';
import { theme } from 'antd';
import { createDesignCssVariables } from '../../theme/design-tokens';
import './style.css';

/**
 * Page content below the official ProLayout mix header (VISUAL_SPEC「内容区顶栏」).
 * Keeps the historical `content-layout` / `content-page` hooks used by page CSS.
 */
export function AppContent({ children }: { children: ReactNode }) {
  const { token } = theme.useToken();
  return (
    <div className="content-layout" style={createDesignCssVariables(token) as CSSProperties}>
      <div className="content-page">{children}</div>
    </div>
  );
}
