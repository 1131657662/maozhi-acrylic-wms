import { useRef, useState } from 'react';
import { Button, Dropdown, Tooltip } from 'antd';
import { DownOutlined, UserOutlined } from '@ant-design/icons';
import { useNavigate } from '@umijs/max';
import { useQuery } from '@tanstack/react-query';
import { useSession } from '../auth/use-session';
import { RequestError } from '../../components/RequestError';
import { componentSize } from '../../theme/design-tokens';
import { identityCopy as t } from './copy';
import { identityKeys } from './queries';
import { useConfirmedLogout } from './logout';
import './account-menu.css';

const items = [
  { key: '/me', label: t.personalInfo },
  { key: '/me#password', label: t.password },
  { key: '/me#sessions', label: t.devices },
  { type: 'divider' as const },
  { key: 'logout', label: t.logout, danger: true },
];

export function AccountMenu() {
  const [open, setOpen] = useState(false);
  const [showName, setShowName] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const navigate = useNavigate();
  const session = useSession();
  const profile = useQuery({ ...identityKeys.profile, enabled: Boolean(session.data), retry: false });
  const logout = useConfirmedLogout();
  const name = profile.data?.displayName || profile.data?.username || session.data?.username;
  return (
    <>
      <Dropdown
        trigger={['click']}
        placement="bottomRight"
        autoFocus
        destroyOnHidden
        open={open}
        onOpenChange={setOpen}
        menu={{
          items,
          onKeyDownCapture: (event) => {
            if (event.key !== 'Escape') return;
            event.stopPropagation();
            setOpen(false);
            trigger.current?.focus();
          },
          onClick: ({ key }) => {
            setOpen(false);
            if (key === 'logout') logout.confirm();
            else navigate(key);
          },
        }}
      >
        <Button
          ref={trigger}
          type="text"
          className="account-menu-trigger"
          style={{ maxWidth: componentSize.identityName }}
          icon={<UserOutlined />}
          aria-haspopup="menu"
          aria-expanded={open}
          aria-label={name || t.title}
          onMouseEnter={() => setShowName(true)}
          onMouseLeave={() => setShowName(false)}
          onFocus={() => setShowName(true)}
          onBlur={() => setShowName(false)}
          onKeyDown={(event) => {
            if (event.key === 'ArrowDown') {
              event.preventDefault();
              setOpen(true);
            }
          }}
        >
          <Tooltip title={name || t.title} trigger={[]} placement="bottomRight" open={showName && !open}>
            <span className="account-menu-name">{name || t.title}</span>
          </Tooltip>
          <DownOutlined aria-hidden />
        </Button>
      </Dropdown>
      {logout.error && <RequestError error={logout.error} />}
    </>
  );
}
