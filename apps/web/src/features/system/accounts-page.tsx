import { useState } from 'react';
import { Alert, Button, Result, Space, Typography } from 'antd';
import { ReloadOutlined, UserOutlined } from '@ant-design/icons';
import { useQuery } from '@tanstack/react-query';
import type { ManagedAccount } from '@wms/contracts';
import { PageShell, StatCard } from '../../components/ui';
import { RequestError } from '../../components/RequestError';
import { spacing } from '../../theme/design-tokens';
import { AccountTable } from '../accounts/account-table';
import { CreateAccountDrawer } from '../accounts/create-account-drawer';
import { ResetPasswordModal } from '../accounts/reset-password-modal';
import { accountCopy as t } from '../accounts/copy';
import { accountKeys } from '../accounts/queries';
import { useIsAdmin } from '../auth/role-gate';
import { useSession } from '../auth/use-session';

/**
 * P12-2 账号管理独立页（/system/accounts）：仅管理员。
 * 列表、创建、停用/启用、重置密码、调整角色与解绑微信都复用 041 + P12-1 的既有能力；
 * 这里只做页面编排，不新增账号删除、角色 CRUD 或权限点配置。
 */
export function AccountsPage() {
  const admin = useIsAdmin();
  const session = useSession();
  const [creating, setCreating] = useState(false);
  const [resetting, setResetting] = useState<ManagedAccount | null>(null);
  const accounts = useQuery({ ...accountKeys.list, enabled: admin, retry: false });
  if (!admin)
    return (
      <PageShell icon={<UserOutlined />} title={t.pageTitle} description={t.pageDescription}>
        <Result status="403" title={t.forbiddenTitle} subTitle={t.forbiddenHint} />
      </PageShell>
    );
  return (
    <PageShell
      icon={<UserOutlined />}
      title={t.pageTitle}
      description={t.pageDescription}
      actions={
        <Space>
          <Button icon={<ReloadOutlined />} loading={accounts.isFetching} onClick={() => void accounts.refetch()}>
            {t.refresh}
          </Button>
          <Button type="primary" onClick={() => setCreating(true)}>
            {t.create}
          </Button>
        </Space>
      }
    >
      <div data-testid="system-accounts-page" style={{ display: 'grid', gap: spacing[16] }}>
        <Alert type="info" showIcon title={t.description} />
        {accounts.data && <AccountStats accounts={accounts.data} />}
        <div
          style={{
            alignItems: 'center',
            display: 'flex',
            flexWrap: 'wrap',
            gap: spacing[8],
            justifyContent: 'space-between',
          }}
        >
          <Typography.Text type="secondary" data-testid="account-count">
            {accounts.data ? t.listHint(accounts.data.length) : t.loading}
          </Typography.Text>
        </div>
        <div style={{ minWidth: 0 }}>
          {accounts.error ? (
            <RequestError error={accounts.error} retry={accounts.refetch} />
          ) : (
            <AccountTable
              accounts={accounts.data ?? []}
              loading={accounts.isLoading}
              currentUsername={session.data?.username ?? ''}
              reset={setResetting}
            />
          )}
        </div>
        <Alert type="warning" showIcon title={t.footerHint} />
      </div>
      {creating && <CreateAccountDrawer onClose={() => setCreating(false)} />}
      {resetting && <ResetPasswordModal account={resetting} onClose={() => setResetting(null)} />}
    </PageShell>
  );
}

function AccountStats({ accounts }: { accounts: ManagedAccount[] }) {
  const enabled = accounts.filter((account) => !account.disabledAt).length;
  const disabled = accounts.length - enabled;
  const bound = accounts.filter((account) => account.miniappAvailable && account.miniappBound).length;
  const unbound = accounts.filter((account) => account.miniappAvailable && !account.miniappBound).length;
  return (
    <div
      data-testid="account-stats"
      style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: spacing[16] }}
    >
      <StatCard label={t.stats.enabled} value={enabled} />
      <StatCard label={t.stats.miniappBound} value={bound} type="success" />
      <StatCard label={t.stats.miniappUnbound} value={unbound} type="processing" />
      <StatCard label={t.stats.disabled} value={disabled} type={disabled ? 'warning' : 'default'} />
    </div>
  );
}
