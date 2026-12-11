import { useState } from 'react';
import { App, Button, Popconfirm, Space, Table, Tag } from 'antd';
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

/** 账号列表：角色、停用/启用、重置密码；停用与重置会立即结束对方全部登录。 */
export function AccountTable({ accounts, loading, currentUsername, reset }: Props) {
  const client = useQueryClient();
  const { message } = App.useApp();
  const [roleTarget, setRoleTarget] = useState<ManagedAccount | null>(null);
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
        locale={{ emptyText: <EmptyState description={t.empty} /> }}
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
            width: 300,
            render: (_, row) => (
              <Space size={4}>
                <Button type="link" size="small" onClick={() => setRoleTarget(row)}>
                  {t.changeRole}
                </Button>
                {row.disabledAt ? (
                  <Button
                    type="link"
                    size="small"
                    loading={status.isPending && status.variables?.username === row.username}
                    onClick={() => status.mutate({ username: row.username, disabled: false })}
                  >
                    {t.enable}
                  </Button>
                ) : (
                  <Popconfirm
                    title={t.confirmDisable(row.username)}
                    okText={t.confirmDisableOk}
                    cancelText={t.cancel}
                    okButtonProps={{ danger: true }}
                    disabled={row.username === currentUsername}
                    onConfirm={() => status.mutate({ username: row.username, disabled: true })}
                  >
                    <Button
                      type="link"
                      size="small"
                      danger
                      disabled={row.username === currentUsername}
                      loading={status.isPending && status.variables?.username === row.username}
                    >
                      {t.disable}
                    </Button>
                  </Popconfirm>
                )}
                <Button type="link" size="small" onClick={() => reset(row)}>
                  {t.reset}
                </Button>
                <Popconfirm
                  title={t.unbindConfirm(row.username)}
                  okText={t.unbindConfirmOk}
                  cancelText={t.cancel}
                  okButtonProps={{ danger: true }}
                  disabled={!row.miniappAvailable || !row.miniappBound}
                  onConfirm={() => unbind.mutate(row.username)}
                >
                  <Button
                    type="link"
                    size="small"
                    danger
                    disabled={!row.miniappAvailable || !row.miniappBound}
                    loading={unbind.isPending && unbind.variables === row.username}
                  >
                    {t.unbindWechat}
                  </Button>
                </Popconfirm>
              </Space>
            ),
          },
        ]}
      />
      {roleTarget && <RoleModal account={roleTarget} onClose={() => setRoleTarget(null)} />}
    </>
  );
}
