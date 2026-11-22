import { theme } from 'antd';
import type { CSSProperties, ReactNode } from 'react';
import { createDesignCssVariables } from '../../theme/design-tokens';
import { RouteBreadcrumbs } from './breadcrumbs';
import './style.css';

export function ContentLayout({ children }: { children: ReactNode }) {
  const { token } = theme.useToken();
  return (
    <div className="content-layout" style={createDesignCssVariables(token) as CSSProperties}>
      <header className="content-header"><RouteBreadcrumbs /></header>
      <div className="content-page">{children}</div>
    </div>
  );
}
