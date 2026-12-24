import { useState } from 'react';
import { PrinterOutlined } from '@ant-design/icons';
import { Button, Space, Tabs } from 'antd';
import { HintTooltip } from '../../components/HintTooltip';
import { useSearchParams } from '@umijs/max';
import { PageShell } from '../../components/ui';
import { useIsAdmin } from '../auth/role-gate';
import { printCopy } from '../print/copy';
import { usePrintSettings } from '../print/keys';
import { AliasesTab } from './aliases-tab';
import { CatalogDrawer } from './catalog-drawer';
import { RecordsTab } from './records-tab';
import { TemplatesTab } from './templates-tab';

const tabKeys = ['templates', 'aliases', 'records'] as const;
type PrintConfigTab = (typeof tabKeys)[number];
const defaultTab: PrintConfigTab = 'templates';

function resolveTab(value: string | null): PrintConfigTab {
  return tabKeys.includes(value as PrintConfigTab) ? (value as PrintConfigTab) : defaultTab;
}

export function PrintConfigPage() {
  const [search, setSearch] = useSearchParams();
  const admin = useIsAdmin();
  const settings = usePrintSettings(admin);
  const activeTab = resolveTab(search.get('tab'));
  const [catalogOpen, setCatalogOpen] = useState(search.get('view') === 'fields');

  function changeTab(key: string) {
    const params = new URLSearchParams(search);
    if (key === defaultTab) params.delete('tab');
    else params.set('tab', key);
    setSearch(params);
  }

  const workbenchUrl = settings.data?.workbenchUrl ?? null;
  const workbenchCheck = settings.data?.lastCheck?.checks.find((check) => check.category === 'workbench');
  const workbenchDisabled = !admin
    ? printCopy.config.workbenchAdminOnly
    : !settings.data
      ? settings.error
        ? printCopy.connection.loadFailed
        : printCopy.config.workbenchLoading
      : !workbenchUrl
        ? printCopy.config.workbenchDisabledNoUrl
        : workbenchCheck?.status === 'failed'
          ? printCopy.config.workbenchDisabledCheckFailed
          : undefined;

  return (
    <PageShell
      title={printCopy.config.title}
      icon={<PrinterOutlined />}
      description={printCopy.config.description}
      actions={
        <Space size={8} wrap>
          <Button onClick={() => setCatalogOpen(true)} data-testid="print-catalog-open">
            {printCopy.config.dataAndFields}
          </Button>
          <HintTooltip title={workbenchDisabled ?? ''} trigger={['hover', 'focus']}>
            <span>
              <Button
                disabled={Boolean(workbenchDisabled)}
                data-testid="print-workbench-open"
                onClick={() => {
                  if (!workbenchUrl) return;
                  window.open(workbenchUrl, '_blank', 'noopener,noreferrer');
                }}
              >
                {printCopy.config.openWorkbench}
              </Button>
            </span>
          </HintTooltip>
        </Space>
      }
    >
      <Tabs
        activeKey={activeTab}
        onChange={changeTab}
        items={[
          { key: 'templates', label: printCopy.config.tabs.templates, children: <TemplatesTab /> },
          { key: 'aliases', label: printCopy.config.tabs.aliases, children: <AliasesTab /> },
          { key: 'records', label: printCopy.config.tabs.records, children: <RecordsTab /> },
        ]}
      />
      <CatalogDrawer open={catalogOpen} onClose={() => setCatalogOpen(false)} />
    </PageShell>
  );
}
