import { Link } from '@umijs/max';
import { BellOutlined } from '@ant-design/icons';
import { Tooltip } from 'antd';
import { identityCopy } from '../../features/identity/copy';
import { MessageMenuLabel } from '../../features/messages/menu-label';
import './style.css';

/** Header bell: the only unread entry (WEB_UX_SPEC §1.3), rendered by ProLayout `actionsRender`. */
export function HeaderMessageLink() {
  return (
    <Tooltip title={identityCopy.messages} trigger={['hover', 'focus']}>
      <Link
        to="/messages"
        className="app-header-message"
        aria-label={identityCopy.messages}
        aria-describedby="header-unread-count"
      >
        <MessageMenuLabel>
          <BellOutlined aria-label={identityCopy.messages} />
        </MessageMenuLabel>
      </Link>
    </Tooltip>
  );
}
