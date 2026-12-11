import { useEffect, useRef, useState } from 'react';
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
  const closedFromKeyboard = useRef(false);
  const openRef = useRef(false);
  const navigate = useNavigate();
  const session = useSession();
  const profile = useQuery({ ...identityKeys.profile, enabled: Boolean(session.data), retry: false });
  const logout = useConfirmedLogout();
  const name = profile.data?.displayName || profile.data?.username || session.data?.username;
  const role = session.data?.role === 'admin' ? t.roleAdmin : session.data?.role === 'operator' ? t.roleOperator : '';
  // 浮层打开时监听 Escape：焦点可能还停在触发器上（autoFocus 过渡帧未完成），不能只依赖菜单内事件。
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') closedFromKeyboard.current = true;
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [open]);
  return (
    <>
      <Dropdown
        trigger={['click']}
        placement="bottomRight"
        autoFocus
        destroyOnHidden
        open={open}
        onOpenChange={(next) => {
          openRef.current = next;
          setOpen(next);
          if (next) {
            closedFromKeyboard.current = false;
            return;
          }
          if (!closedFromKeyboard.current) return;
          closedFromKeyboard.current = false;
          // 关闭动画期间 rc-dropdown 的 autoFocus 过渡帧可能把焦点留在已关闭的浮层上；
          // 等浮层卸载后再回焦触发器（期间若重新打开则放弃）。
          window.setTimeout(() => {
            if (!openRef.current) trigger.current?.focus();
          }, 250);
        }}
        menu={{
          items: [
            {
              type: 'group' as const,
              key: 'account-summary',
              label: (
                <div className="account-menu-summary">
                  <strong className="account-menu-summary-name">{name || t.title}</strong>
                  {role && <span className="account-menu-summary-role">{role}</span>}
                </div>
              ),
              children: [],
            },
            ...items,
          ],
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
