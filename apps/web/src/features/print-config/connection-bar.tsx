import { useState } from 'react';
import { Button, Space, Tag, Typography } from 'antd';
import { HintTooltip } from '../../components/HintTooltip';
import { listTime } from '@wms/contracts';
import { printCopy } from '../print/copy';
import { usePrintSettings } from '../print/keys';
import { SettingsDrawer } from './settings-drawer';

/** 模板页签顶部紧凑连接状态条（仅 admin）：只读显示部署侧凭据状态与四类最近检查。 */
export function ConnectionBar() {
  const [open, setOpen] = useState(false);
  const settings = usePrintSettings(true);
  const data = settings.data;
  const checks = data?.lastCheck?.checks ?? [];
  const passed = checks.filter((check) => check.status === 'ok').length;
  return (
    <section className="wms-print-connection" data-testid="print-connection-bar" aria-label={printCopy.connection.title}>
      <div className="wms-print-connection-row">
        <Space wrap size={8} align="center">
          <Typography.Text strong>{printCopy.connection.title}</Typography.Text>
          {settings.isLoading && !data ? (
            <Typography.Text type="secondary">读取中…</Typography.Text>
          ) : settings.error && !data ? (
            <Space size={8}>
              <Typography.Text type="secondary">{printCopy.connection.loadFailed}</Typography.Text>
              <Button size="small" onClick={() => void settings.refetch()}>
                {printCopy.config.retry}
              </Button>
            </Space>
          ) : (
            <>
              <Tag color={data?.credentials.exportBaseUrlConfigured ? 'success' : 'default'}>
                {printCopy.connection.credentials.exportBaseUrl}：
                {data?.credentials.exportBaseUrlConfigured
                  ? printCopy.connection.configured
                  : printCopy.connection.notConfigured}
              </Tag>
              <Tag color={data?.credentials.apiTokenConfigured ? 'success' : 'default'}>
                {printCopy.connection.credentials.apiToken}：
                {data?.credentials.apiTokenConfigured
                  ? printCopy.connection.configured
                  : printCopy.connection.notConfigured}
              </Tag>
              <Tag color={data?.credentials.readerConfigured ? 'success' : 'default'}>
                {printCopy.connection.credentials.reader}：
                {data?.credentials.readerConfigured
                  ? printCopy.connection.configured
                  : printCopy.connection.notConfigured}
              </Tag>
            </>
          )}
        </Space>
        <Space size={8}>
          {data && (
            <Typography.Text type="secondary" data-testid="print-connection-summary">
              {data.lastCheck
                ? `${printCopy.connection.lastCheck}：${listTime(data.lastCheck.checkedAt)} · ${printCopy.connection.lastCheckSummary(passed, checks.length)}`
                : printCopy.connection.neverChecked}
            </Typography.Text>
          )}
          <Button size="small" onClick={() => setOpen(true)}>
            {printCopy.connection.settingsButton}
          </Button>
        </Space>
      </div>
      {checks.length > 0 && (
        <Space wrap size={4} className="wms-print-connection-checks">
          {checks.map((check) => (
            <HintTooltip key={check.category} title={check.message} trigger={['hover', 'focus']}>
              <Tag
                tabIndex={0}
                color={check.status === 'ok' ? 'success' : 'error'}
                data-testid={`print-connection-${check.category}`}
              >
                {printCopy.connection.categories[check.category]}：
                {check.status === 'ok' ? printCopy.connection.ok : printCopy.connection.failed}
              </Tag>
            </HintTooltip>
          ))}
        </Space>
      )}
      <SettingsDrawer open={open} onClose={() => setOpen(false)} />
    </section>
  );
}
