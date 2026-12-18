import { useEffect, useRef, useState } from 'react';
import { App, Button, Dropdown, Popconfirm, Space, Table, Tag } from 'antd';
import type { MenuProps } from 'antd';
import { MoreOutlined } from '@ant-design/icons';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { accountRoleLabels, type ManagedAccount } from '@wms/contracts';
import { formatTime } from '../../lib/format-time';
import { RequestError } from '../../components/RequestError';
import { EmptyState } from '../../components/ui';
import { fontSize } from '../../theme/design-tokens';
import { setAccountDisabled, unbindAccountWechat } from './commands';
import { accountCopy as t } from './copy';
import { accountKeys } from './queries';
import { RoleModal } from './role-modal';

interface Props {
  accounts: ManagedAccount[];
  loading: boolean;
  currentUsername: string;
  reset: (account: ManagedAccount) => void;
}

interface PendingConfirm {
  kind: 'disable' | 'unbind';
  account: ManagedAccount;
}

/**
 * 账号列表：调整角色保持直达；重置密码、停用/启用、解绑微信收进行内「更多」。
 * 停用与解绑仍用危险 Popconfirm 二次确认，重置密码仍进原 Modal；启用沿用原流程。
 * 「更多」支持键盘打开/方向键/Esc 关闭与焦点回焦；打开菜单不改变行布局。
 */
export function AccountTable({ accounts, loading, currentUsername, reset }: Props) {
  const client = useQueryClient();
  const { message } = App.useApp();
  const [roleTarget, setRoleTarget] = useState<ManagedAccount | null>(null);
  const [menuFor, setMenuFor] = useState<string | null>(null);
  const [pending, setPending] = useState<PendingConfirm | null>(null);
  const trigger = useRef<HTMLElement | null>(null);
  const overlay = useRef(false);
  const menuOpen = useRef(false);
  const closedFromKeyboard = useRef(false);
  const actionPicked = useRef(false);
  const status = useMutation({
    meta: { skipWorkbenchRefresh: true },
    mutationFn: ({ username, disabled }: { username: string; disabled: boolean }) =>
      setAccountDisabled(username, disabled),
    onSuccess: async (account) => {
      await client.invalidateQueries({ queryKey: accountKeys._def });
      void message.success(account.disabledAt ? t.disabledDone(account.username) : t.enabledDone(account.username));
    },
  });
  const unbind = useMutation({
    meta: { skipWorkbenchRefresh: true },
    mutationFn: (username: string) => unbindAccountWechat(username),
    onSuccess: async (account) => {
      await client.invalidateQueries({ queryKey: accountKeys._def });
      void message.success(t.unbindDone(account.username));
    },
  });
  const returnFocus = () => {
    requestAnimationFrame(() => {
      if (overlay.current) return;
      const node = trigger.current;
      if (node?.isConnected) node.focus({ preventScroll: true });
    });
  };
  // 浮层打开时监听 Escape：焦点可能还停在触发器上（autoFocus 过渡帧未完成），不能只依赖菜单内事件。
  useEffect(() => {
    if (!menuFor) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') closedFromKeyboard.current = true;
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [menuFor]);
  const changeMenu = (username: string, next: boolean) => {
    menuOpen.current = next;
    if (next) {
      if (typeof document !== 'undefined' && document.activeElement instanceof HTMLElement)
        trigger.current = document.activeElement;
      overlay.current = false;
      closedFromKeyboard.current = false;
      actionPicked.current = false;
      setMenuFor(username);
      return;
    }
    setMenuFor(null);
    if (!closedFromKeyboard.current && !actionPicked.current) return;
    closedFromKeyboard.current = false;
    actionPicked.current = false;
    // 关闭动画期间 rc-dropdown 的 autoFocus 过渡帧可能把焦点留在已关闭的浮层上；
    // 等浮层卸载后再回焦触发器（期间若重新打开或转入二次确认则放弃）。
    window.setTimeout(() => {
      if (!menuOpen.current && !overlay.current) trigger.current?.focus();
    }, 250);
  };
  const closeConfirm = () => {
    overlay.current = false;
    setPending(null);
    returnFocus();
  };
  const confirmPending = () => {
    if (!pending) return;
    const { kind, account } = pending;
    overlay.current = false;
    setPending(null);
    if (kind === 'disable') status.mutate({ username: account.username, disabled: true });
    else unbind.mutate(account.username);
    returnFocus();
  };
  const onMore = (account: ManagedAccount, key: string) => {
    actionPicked.current = true;
    if (key === 'disable') {
      overlay.current = true;
      setPending({ kind: 'disable', account });
    } else if (key === 'enable') status.mutate({ username: account.username, disabled: false });
    else if (key === 'reset') {
      overlay.current = true;
      reset(account);
    } else if (key === 'unbind') {
      overlay.current = true;
      setPending({ kind: 'unbind', account });
    }
  };
  const moreItems = (account: ManagedAccount): MenuProps['items'] => [
    { key: 'reset', label: t.reset },
    account.disabledAt
      ? { key: 'enable', label: t.enable }
      : { key: 'disable', label: t.disable, danger: true, disabled: account.username === currentUsername },
    { key: 'unbind', label: t.unbindWechat, danger: true, disabled: !account.miniappAvailable || !account.miniappBound },
  ];
  return (
    <>
      {status.error && <RequestError error={status.error} />}
      {unbind.error && <RequestError error={unbind.error} />}
      <Table<ManagedAccount>
        data-testid="account-table"
        rowKey="username"
        dataSource={accounts}
        loading={loading}
        size="middle"
        pagination={false}
        scroll={{ x: 'max-content' }}
        locale={{ emptyText: loading ? <span aria-hidden /> : <EmptyState description={t.empty} /> }}
        columns={[
          {
            title: t.columns.username,
            dataIndex: 'username',
            width: 200,
            render: (_, row) => (
              <Space size={4}>
                <span>{row.username}</span>
                {row.username === currentUsername && <Tag color="processing">{t.self}</Tag>}
              </Space>
            ),
          },
          { title: t.columns.displayName, width: 140, render: (_, row) => row.displayName ?? t.dash },
          {
            title: t.columns.role,
            width: 100,
            render: (_, row) => <Tag color={row.role === 'admin' ? 'processing' : undefined}>{accountRoleLabels[row.role]}</Tag>,
          },
          {
            title: t.columns.status,
            width: 100,
            render: (_, row) => (row.disabledAt ? <Tag>{t.disabled}</Tag> : <Tag color="success">{t.enabled}</Tag>),
          },
          {
            title: t.columns.lastLogin,
            width: 160,
            render: (_, row) => (row.lastLoginAt ? formatTime(row.lastLoginAt) : t.neverLoggedIn),
          },
          {
            title: t.columns.miniapp,
            width: 170,
            render: (_, row) => {
              if (!row.miniappAvailable) {
                return (
                  <Space orientation="vertical" size={0}>
                    <Tag>{t.miniappNotAvailable}</Tag>
                    <span style={{ fontSize: fontSize.auxiliary, opacity: 0.65 }}>{t.miniappNotAvailableHint}</span>
                  </Space>
                );
              }
              return (
                <Space orientation="vertical" size={0}>
                  <Tag color={row.miniappBound ? 'success' : undefined}>
                    {row.miniappBound ? t.miniappBound : t.miniappUnbound}
                  </Tag>
                  <span style={{ fontSize: fontSize.auxiliary, opacity: 0.65 }}>
                    {row.miniappLastLoginAt
                      ? t.miniappLastLogin(formatTime(row.miniappLastLoginAt))
                      : t.miniappBoundHint}
                  </span>
                </Space>
              );
            },
          },
          {
            title: t.columns.actions,
            width: 160,
            render: (_, row) => {
              const pendingForRow = pending?.account.username === row.username ? pending : null;
              return (
                <Space size={4}>
                  <Button type="link" size="small" onClick={() => setRoleTarget(row)}>
                    {t.changeRole}
                  </Button>
                  <Popconfirm
                    open={Boolean(pendingForRow)}
                    title={
                      pendingForRow?.kind === 'unbind' ? t.unbindConfirm(row.username) : t.confirmDisable(row.username)
                    }
                    okText={pendingForRow?.kind === 'unbind' ? t.unbindConfirmOk : t.confirmDisableOk}
                    cancelText={t.cancel}
                    okButtonProps={{ danger: true }}
                    disabled={!pendingForRow}
                    onConfirm={confirmPending}
                    onCancel={closeConfirm}
                    onOpenChange={(next) => {
                      if (!next && pendingForRow) closeConfirm();
                    }}
                  >
                    <span style={{ display: 'inline-flex' }}>
                      <Dropdown
                        trigger={['click']}
                        autoFocus
                        destroyOnHidden
                        open={menuFor === row.username}
                        onOpenChange={(next) => changeMenu(row.username, next)}
                        menu={{
                          items: moreItems(row),
                          onClick: ({ key }) => onMore(row, key),
                        }}
                      >
                        <Button
                          type="link"
                          size="small"
                          icon={<MoreOutlined aria-hidden />}
                          aria-haspopup="menu"
                          aria-expanded={menuFor === row.username}
                          loading={
                            (status.isPending && status.variables?.username === row.username) ||
                            (unbind.isPending && unbind.variables === row.username)
                          }
                          onClick={(event) => {
                            trigger.current = event.currentTarget;
                          }}
                        >
                          {t.more}
                        </Button>
                      </Dropdown>
                    </span>
                  </Popconfirm>
                </Space>
              );
            },
          },
        ]}
      />
      {roleTarget && <RoleModal account={roleTarget} onClose={() => setRoleTarget(null)} />}
    </>
  );
}
