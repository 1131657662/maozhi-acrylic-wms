import { Result, Tabs } from 'antd';
import { ToolOutlined } from '@ant-design/icons';
import { Navigate, useSearchParams } from '@umijs/max';
import { PageShell } from '../../components/ui';
import { useIsAdmin } from '../auth/role-gate';
import { AccountingPeriodTab } from '../accounting-periods/period-tab';
import { accountCopy } from '../accounts/copy';
import { BackupTab } from './backup-tab';
import { HealthTab } from './health-tab';
import { AdvancedTab } from './advanced-tab';
import { maintenanceCopy as t } from './copy';

const tabKeys = ['health', 'backup', 'period', 'advanced'] as const;
type MaintenanceTab = (typeof tabKeys)[number];

function resolveTab(value: string | null): MaintenanceTab {
  return tabKeys.includes(value as MaintenanceTab) ? (value as MaintenanceTab) : 'health';
}

/**
 * P12-3 系统维护：4 个 tab 写 URL，默认健康；旧账号 tab 跳到独立账号页，
 * 旧库存切换 tab 跳到高级；未知 tab 回默认。整页仍仅管理员可用。
 */
export function MaintenancePage() {
  const admin = useIsAdmin();
  const [search, setSearch] = useSearchParams();
  const raw = search.get('tab');
  if (!admin)
    return (
      <PageShell icon={<ToolOutlined />} title={t.title} description={t.description}>
        <Result
          status="403"
          title={accountCopy.maintenanceForbiddenTitle}
          subTitle={accountCopy.maintenanceForbiddenHint}
        />
      </PageShell>
    );
  if (raw === 'accounts') return <Navigate to="/system/accounts" replace />;
  if (raw === 'bucket-switch') return <Navigate to="/maintenance?tab=advanced" replace />;
  if (raw && !tabKeys.includes(raw as MaintenanceTab)) return <Navigate to="/maintenance" replace />;
  function changeTab(key: string) {
    const params = new URLSearchParams(search);
    params.set('tab', key);
    setSearch(params);
  }
  return (
    <PageShell icon={<ToolOutlined />} title={t.title} description={t.description}>
      <Tabs
        activeKey={resolveTab(raw)}
        onChange={changeTab}
        items={[
          { key: 'health', label: t.tabs.health, children: <HealthTab /> },
          { key: 'backup', label: t.tabs.backup, children: <BackupTab /> },
          { key: 'period', label: t.tabs.period, children: <AccountingPeriodTab /> },
          { key: 'advanced', label: t.tabs.advanced, children: <AdvancedTab /> },
        ]}
      />
    </PageShell>
  );
}
