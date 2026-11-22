import { useState } from 'react';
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

const items = [
  { key: '/me', label: t.personalInfo },
  { key: '/me#password', label: t.password },
  { key: '/me#sessions', label: t.devices },
  { type: 'divider' as const },
  { key: 'logout', label: t.logout, danger: true },
];

export function AccountMenu() {
  const [open, setOpen] = useState(false);
  const navigate = useNavigate();
  const session = useSession();
  const profile = useQuery({ ...identityKeys.profile, enabled: Boolean(session.data), retry: false });
  const logout = useConfirmedLogout();
  const name = profile.data?.displayName || profile.data?.username || session.data?.username;
  return (
    <>
      <Tooltip title={open ? null : name || t.title} trigger={['hover', 'focus']} placement="bottomRight">
        <Dropdown
          trigger={['click']}
          placement="bottomRight"
          autoFocus
          open={open}
          onOpenChange={setOpen}
          menu={{
            items,
            onClick: ({ key }) => {
              setOpen(false);
              if (key === 'logout') logout.confirm();
              else navigate(key);
            },
          }}
        >
          <Button
            type="text"
            style={{ maxWidth: componentSize.identityName }}
            icon={<UserOutlined />}
            aria-haspopup="menu"
            aria-expanded={open}
            aria-label={name || t.title}
            onKeyDown={(event) => {
              if (event.key === 'ArrowDown') {
                event.preventDefault();
                setOpen(true);
              }
            }}
          >
            <span className="content-user-name">{name || t.title}</span>
            <DownOutlined aria-hidden />
          </Button>
        </Dropdown>
      </Tooltip>
      {logout.error && <RequestError error={logout.error} />}
    </>
  );
}
