import { Result, Tabs } from 'antd';
import { ToolOutlined } from '@ant-design/icons';
import { PageShell } from '../../components/ui';
import { useIsAdmin } from '../auth/role-gate';
import { AccountingPeriodTab } from '../accounting-periods/period-tab';
import { periodCopy } from '../accounting-periods/copy';
import { AccountTab } from '../accounts/account-tab';
import { accountCopy } from '../accounts/copy';
import { BucketSwitchTab } from '../stock/bucket-switch/bucket-switch-tab';
import { switchCopy } from '../stock/bucket-switch/copy';
import { BackupTab } from './backup-tab';
import { HealthTab } from './health-tab';
import { maintenanceCopy as t } from './copy';

/**
 * 系统维护：备份 / 健康 / 会计期间 / 账号 / 库存切换。
 * 041 起整页仅管理员可用（/maintenance/* 全部路由已是 admin-only），仓管员看到中文说明而不是空页或报错。
 */
export function MaintenancePage() {
  const admin = useIsAdmin();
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
  return (
    <PageShell icon={<ToolOutlined />} title={t.title} description={t.description}>
      <Tabs
        destroyOnHidden
        defaultActiveKey="backup"
        items={[
          { key: 'backup', label: t.backup, children: <BackupTab /> },
          { key: 'health', label: t.health, children: <HealthTab /> },
          { key: 'period', label: periodCopy.tab, children: <AccountingPeriodTab /> },
          { key: 'accounts', label: accountCopy.tab, children: <AccountTab /> },
          { key: 'bucket-switch', label: switchCopy.tab, children: <BucketSwitchTab /> },
        ]}
      />
    </PageShell>
  );
}
