import { useEffect, useState } from 'react';
import { App, Button, Drawer, Input, InputNumber, Skeleton, Space, Tag, Typography } from 'antd';
import { useQueryClient } from '@tanstack/react-query';
import { RequestError } from '../../components/RequestError';
import { z } from 'zod';
import { printCopy } from '../print/copy';
import { printErrorText } from '../print/errors';
import { savePrintSettings, testPrintSettings } from '../print/api';
import { printKeys, usePrintSettings } from '../print/keys';
import { listTime, printConnectionTestSchema, type PrintConnectionCheck } from '@wms/contracts';

type PrintConnectionTest = z.infer<typeof printConnectionTestSchema>;

function validateWorkbenchUrl(value: string): string | null {
  const text = value.trim();
  if (!text) return null;
  try {
    const url = new URL(text);
    if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash)
      return '工作台地址必须是 HTTPS 地址，且不能包含账号、密码或查询内容';
  } catch {
    return '工作台地址必须是 HTTPS 地址，且不能包含账号、密码或查询内容';
  }
  return null;
}

export function CheckList({ checks }: { checks: readonly PrintConnectionCheck[] }) {
  if (!checks.length)
    return <Typography.Text type="secondary">{printCopy.settings.checksEmpty}</Typography.Text>;
  return (
    <div className="wms-print-check-list" data-testid="print-connection-checks">
      {checks.map((check) => (
        <div key={check.category} className="wms-print-check-row" data-testid={`print-check-${check.category}`}>
          <Space size={8} wrap>
            <Typography.Text strong>
              {printCopy.connection.categories[check.category] ?? check.label}
            </Typography.Text>
            <Tag color={check.status === 'ok' ? 'success' : 'error'}>
              {check.status === 'ok' ? printCopy.connection.ok : printCopy.connection.failed}
            </Tag>
            <Typography.Text type="secondary">{check.checkedAt ? listTime(check.checkedAt) : ''}</Typography.Text>
          </Space>
          <Typography.Text type={check.status === 'ok' ? 'secondary' : undefined}>{check.message}</Typography.Text>
        </div>
      ))}
    </div>
  );
}

export function SettingsDrawer({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { message } = App.useApp();
  const client = useQueryClient();
  const settings = usePrintSettings(open);
  const [workbenchUrl, setWorkbenchUrl] = useState('');
  const [timeoutSeconds, setTimeoutSeconds] = useState(30);
  const [defaultCopies, setDefaultCopies] = useState(1);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastTest, setLastTest] = useState<PrintConnectionTest | null>(null);

  useEffect(() => {
    if (!open || !settings.data) return;
    setWorkbenchUrl(settings.data.workbenchUrl ?? '');
    setTimeoutSeconds(settings.data.timeoutSeconds);
    setDefaultCopies(settings.data.defaultCopies);
    setError(null);
    setLastTest(null);
  }, [open, settings.data]);

  async function save() {
    const urlError = validateWorkbenchUrl(workbenchUrl);
    if (urlError) {
      setError(urlError);
      return;
    }
    if (timeoutSeconds < 5 || timeoutSeconds > 120) {
      setError('超时请填写 5–120 秒');
      return;
    }
    if (defaultCopies < 1 || defaultCopies > 50) {
      setError('默认份数请填写 1–50 份');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await savePrintSettings({
        workbenchUrl: workbenchUrl.trim() ? workbenchUrl.trim() : null,
        timeoutSeconds,
        defaultCopies,
      });
      message.success(printCopy.settings.saved);
      await client.invalidateQueries({ queryKey: printKeys.settings.queryKey });
    } catch (caught) {
      setError(printErrorText(caught));
    } finally {
      setSaving(false);
    }
  }

  async function runCheck() {
    setTesting(true);
    setError(null);
    try {
      const result = await testPrintSettings();
      setLastTest(result);
      message.success(printCopy.settings.testDone);
      await client.invalidateQueries({ queryKey: printKeys.settings.queryKey });
    } catch (caught) {
      setError(printErrorText(caught));
      message.error(printCopy.settings.testFailed);
    } finally {
      setTesting(false);
    }
  }

  const credentials = settings.data?.credentials;
  const checks = lastTest?.checks ?? settings.data?.lastCheck?.checks ?? [];

  return (
    <Drawer
      title={printCopy.settings.title}
      open={open}
      onClose={onClose}
      size={480}
      destroyOnHidden
      data-testid="print-settings-drawer"
      footer={
        <Space style={{ width: '100%', justifyContent: 'flex-end' }}>
          <Button onClick={onClose}>{printCopy.settings.close}</Button>
          <Button type="primary" loading={saving} onClick={() => void save()}>
            {saving ? printCopy.settings.saving : printCopy.settings.save}
          </Button>
        </Space>
      }
    >
      {!settings.data && settings.error ? (
        <RequestError
          error={settings.error}
          title={printCopy.connection.loadFailed}
          retry={() => void settings.refetch()}
        />
      ) : !settings.data ? (
        <Skeleton active paragraph={{ rows: 6 }} />
      ) : (
        <Space orientation="vertical" size={16} style={{ width: '100%' }}>
          {error && <Typography.Text type="danger">{error}</Typography.Text>}
          <div className="wms-print-field">
            <label htmlFor="print-workbench-url">{printCopy.settings.workbenchUrl}</label>
            <Input
              id="print-workbench-url"
              aria-label={printCopy.settings.workbenchUrl}
              placeholder={printCopy.settings.workbenchUrlPlaceholder}
              value={workbenchUrl}
              onChange={(event) => {
                setWorkbenchUrl(event.target.value);
                setError(null);
              }}
              allowClear
            />
            <Typography.Text type="secondary">{printCopy.settings.workbenchUrlHint}</Typography.Text>
          </div>
          <div className="wms-print-field">
            <label htmlFor="print-timeout">{printCopy.settings.timeout}</label>
            <InputNumber
              id="print-timeout"
              aria-label={printCopy.settings.timeout}
              min={5}
              max={120}
              value={timeoutSeconds}
              onChange={(value) => setTimeoutSeconds(Number(value) || 30)}
            />
            <Typography.Text type="secondary">{printCopy.settings.timeoutHint}</Typography.Text>
          </div>
          <div className="wms-print-field">
            <label htmlFor="print-default-copies">{printCopy.settings.defaultCopies}</label>
            <InputNumber
              id="print-default-copies"
              aria-label={printCopy.settings.defaultCopies}
              min={1}
              max={50}
              value={defaultCopies}
              onChange={(value) => setDefaultCopies(Number(value) || 1)}
            />
            <Typography.Text type="secondary">{printCopy.settings.defaultCopiesHint}</Typography.Text>
          </div>
          <section>
            <Typography.Title level={5} style={{ marginTop: 0 }}>
              {printCopy.settings.deploymentTitle}
            </Typography.Title>
            <Space wrap size={8}>
              <Tag color={credentials?.exportBaseUrlConfigured ? 'success' : 'default'}>
                {printCopy.connection.credentials.exportBaseUrl}：
                {credentials?.exportBaseUrlConfigured
                  ? printCopy.connection.configured
                  : printCopy.connection.notConfigured}
              </Tag>
              <Tag color={credentials?.apiTokenConfigured ? 'success' : 'default'}>
                {printCopy.connection.credentials.apiToken}：
                {credentials?.apiTokenConfigured ? printCopy.connection.configured : printCopy.connection.notConfigured}
              </Tag>
              <Tag color={credentials?.readerConfigured ? 'success' : 'default'}>
                {printCopy.connection.credentials.reader}：
                {credentials?.readerConfigured ? printCopy.connection.configured : printCopy.connection.notConfigured}
              </Tag>
            </Space>
            <Typography.Paragraph type="secondary" className="wms-print-note">
              {printCopy.settings.separateHint}
            </Typography.Paragraph>
          </section>
          <section>
            <Space align="center" wrap>
              <Typography.Title level={5} style={{ margin: 0 }}>
                {printCopy.settings.checksTitle}
              </Typography.Title>
              <Button loading={testing} onClick={() => void runCheck()}>
                {testing ? printCopy.connection.checking : printCopy.connection.checkButton}
              </Button>
            </Space>
            <Typography.Paragraph type="secondary" className="wms-print-note">
              {printCopy.connection.checkNote}
            </Typography.Paragraph>
            <CheckList checks={checks} />
          </section>
        </Space>
      )}
    </Drawer>
  );
}
