import { theme, Tooltip } from 'antd';
import { BellOutlined } from '@ant-design/icons';
import { Link } from '@umijs/max';
import { AccountMenu } from '../../features/identity/account-menu';
import { identityCopy } from '../../features/identity/copy';
import { MessageMenuLabel } from '../../features/messages/menu-label';
import type { CSSProperties, ReactNode } from 'react';
import { createDesignCssVariables } from '../../theme/design-tokens';
import { RouteBreadcrumbs } from './breadcrumbs';
import './style.css';

export function ContentLayout({ children }: { children: ReactNode }) {
  const { token } = theme.useToken();
  return (
    <div className="content-layout" style={createDesignCssVariables(token) as CSSProperties}>
      <header className="content-header">
        <RouteBreadcrumbs />
        <div className="content-header-actions">
          <Tooltip title={identityCopy.messages} trigger={['hover', 'focus']}>
            <Link
              to="/messages"
              className="content-message"
              aria-label={identityCopy.messages}
              aria-describedby="header-unread-count"
            >
              <MessageMenuLabel header>
                <BellOutlined aria-label={identityCopy.messages} />
              </MessageMenuLabel>
            </Link>
          </Tooltip>
          <AccountMenu />
        </div>
      </header>
      <div className="content-page">{children}</div>
    </div>
  );
}
