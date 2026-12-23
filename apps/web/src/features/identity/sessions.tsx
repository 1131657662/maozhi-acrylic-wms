import { useRef } from 'react';
import { App, Button, Popconfirm, Table, Tag, Typography } from 'antd';
import { useQuery } from '@tanstack/react-query';
import { AUTH_POLICY, auditChannelText, listTime, type AccountSession } from '@wms/contracts';
import { Card } from '../../components/ui/Card';
import { RequestError } from '../../components/RequestError';
import { identityCopy as t } from './copy';
import { identityKeys, useSessionRevoke } from './queries';

export function SessionsCard() {
  const query = useQuery(identityKeys.sessions);
  const revoke = useSessionRevoke();
  const { message } = App.useApp();
  const revokeTrigger = useRef<HTMLElement | null>(null);
  const restoreRevokeFocus = () => {
    requestAnimationFrame(() => {
      const node = revokeTrigger.current;
      if (node?.isConnected) node.focus({ preventScroll: true });
    });
  };
  async function revokeSession(row: AccountSession) {
    try {
      await revoke.mutateAsync(row.id);
      if (!row.isCurrent) void message.success(t.revoked);
    } catch {
      /* 失败原因在列表下方 RequestError 展示；可重试。 */
    }
  }
  return (
    <Card
      title={
        <h2 tabIndex={-1} style={{ font: 'inherit', margin: 0 }}>
          {t.sessions}
        </h2>
      }
      testId="identity-sessions"
    >
      <Typography.Paragraph type="secondary">{t.sessionsHint}</Typography.Paragraph>
      {query.error && <RequestError error={query.error} retry={() => query.refetch()} />}
      {revoke.error && <RequestError error={revoke.error} />}
      <Table<AccountSession>
        rowKey="id"
        loading={query.isLoading}
        dataSource={query.data}
        pagination={{ pageSize: AUTH_POLICY.sessionPageSize, hideOnSinglePage: true, showSizeChanger: false }}
        columns={[
          { title: t.sessionChannel, dataIndex: 'channel', render: auditChannelText },
          { title: t.created, dataIndex: 'createdAt', render: listTime },
          { title: t.sessionExpires, dataIndex: 'expiresAt', render: listTime },
          { title: t.status, render: (_, row) => (row.isCurrent ? <Tag>{t.current}</Tag> : t.active) },
          {
            title: t.action,
            render: (_, row) => (
              <Popconfirm
                title={t.revokeConfirm}
                description={row.isCurrent ? t.revokeCurrent : t.revokeDetail}
                okText={t.revoke}
                cancelText={t.cancel}
                okButtonProps={{ danger: true }}
                onConfirm={() => revokeSession(row)}
                onOpenChange={(next) => {
                  if (!next) restoreRevokeFocus();
                }}
              >
                <Button
                  danger
                  size="small"
                  disabled={revoke.isPending}
                  loading={revoke.isPending && revoke.variables === row.id}
                  onClick={(event) => {
                    revokeTrigger.current = event.currentTarget;
                  }}
                >
                  {t.revoke}
                </Button>
              </Popconfirm>
            ),
          },
        ]}
      />
    </Card>
  );
}
