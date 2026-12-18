import { useState } from 'react';
import { Alert, Button, Space, Typography } from 'antd';
import { useQuery } from '@tanstack/react-query';
import type { ManagedAccount } from '@wms/contracts';
import { RequestError } from '../../components/RequestError';
import { spacing } from '../../theme/design-tokens';
import { useIsAdmin } from '../auth/role-gate';
import { useSession } from '../auth/use-session';
import { AccountTable } from './account-table';
import { accountCountKind, accountListState } from './account-list-state';
import { CreateAccountDrawer } from './create-account-drawer';
import { ResetPasswordModal } from './reset-password-modal';
import { accountCopy as t } from './copy';
import { accountKeys } from './queries';

/**
 * 系统维护页「账号」页签（041）：只有管理员可用。
 * P22：与独立账号页共用账号列表的互斥状态；仓管员打开时不发账号列表请求。
 */
export function AccountTab() {
  const admin = useIsAdmin();
  const session = useSession();
  const [creating, setCreating] = useState(false);
  const [resetting, setResetting] = useState<ManagedAccount | null>(null);
  const accounts = useQuery({ ...accountKeys.list, enabled: admin, retry: false });
  if (!admin)
    return <Alert type="warning" showIcon title={t.forbiddenTitle} description={t.forbiddenHint} />;
  const state = accountListState({
    isLoading: accounts.isLoading,
    isError: Boolean(accounts.error),
    accounts: accounts.data,
  });
  const countKind = accountCountKind(state);
  const countText =
    countKind === 'error'
      ? t.loadFailed
      : countKind === 'loading'
        ? t.loading
        : t.listHint(accounts.data?.length ?? 0);
  return (
    <div style={{ display: 'grid', gap: spacing[16] }}>
      <Alert type="info" showIcon title={t.description} />
      <div
        style={{
          alignItems: 'center',
          display: 'flex',
          flexWrap: 'wrap',
          gap: spacing[8],
          justifyContent: 'space-between',
        }}
      >
        <Typography.Text type="secondary" data-testid="account-count" data-state={state}>
          {countText}
        </Typography.Text>
        <Space>
          <Button loading={accounts.isFetching} onClick={() => void accounts.refetch()}>
            {t.refresh}
          </Button>
          <Button type="primary" onClick={() => setCreating(true)}>
            {t.create}
          </Button>
        </Space>
      </div>
      {state === 'error' ? (
        <RequestError error={accounts.error} retry={accounts.refetch} />
      ) : (
        <AccountTable
          accounts={state === 'loading' ? [] : accounts.data ?? []}
          loading={state === 'loading'}
          currentUsername={session.data?.username ?? ''}
          reset={setResetting}
        />
      )}
      {creating && <CreateAccountDrawer onClose={() => setCreating(false)} />}
      {resetting && <ResetPasswordModal account={resetting} onClose={() => setResetting(null)} />}
    </div>
  );
}
