import { useMemo, useState } from 'react';
import { Alert, App, Button, Empty, Input, Popconfirm, Select, Space, Table, Tag, Typography } from 'antd';
import { useQueryClient } from '@tanstack/react-query';
import { listTime, type PrintButtonKey, type PrintTemplate } from '@wms/contracts';
import { RequestError } from '../../components/RequestError';
import { useOwnerDirectory } from '../../components/owner-filter/owner-select';
import { useIsAdmin } from '../auth/role-gate';
import { printCopy } from '../print/copy';
import { printErrorText } from '../print/errors';
import { publishPrintTemplate, updatePrintTemplate } from '../print/api';
import { printKeys, usePrintButtons, usePrintTemplates } from '../print/keys';
import { PRINT_CONFIG_PAGE_SIZE } from '../print/constants';
import { ConnectionBar } from './connection-bar';
import { TemplateDrawer, type TemplateDrawerMode } from './template-drawer';

const copy = printCopy.templates;

function formatLabel(format: string): string {
  if (format === 'both') return 'PDF / XLSX';
  return format.toUpperCase();
}

function statusOptions() {
  return [
    { value: 'all', label: copy.filterStatusAll },
    { value: 'enabled', label: copy.filterStatusEnabled },
    { value: 'disabled', label: copy.filterStatusDisabled },
  ];
}

export function TemplatesTab() {
  const { message } = App.useApp();
  const client = useQueryClient();
  const admin = useIsAdmin();
  const buttons = usePrintButtons();
  const { owners } = useOwnerDirectory();
  const [buttonKey, setButtonKey] = useState('');
  const [ownerCode, setOwnerCode] = useState('');
  const [status, setStatus] = useState<'all' | 'enabled' | 'disabled'>('all');
  const [keyword, setKeyword] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(PRINT_CONFIG_PAGE_SIZE);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [drawer, setDrawer] = useState<{ mode: TemplateDrawerMode; template: PrintTemplate | null } | null>(null);
  const templates = usePrintTemplates(
    {
      scope: admin ? 'manage' : 'business',
      ...(buttonKey ? { buttonKey: buttonKey as PrintButtonKey } : {}),
      ...(ownerCode ? { ownerCode } : {}),
    },
    true,
  );
  const filtered = useMemo(() => {
    const needle = keyword.trim().toLowerCase();
    return (templates.data?.items ?? [])
      .filter((template) => (status === 'all' ? true : status === 'enabled' ? template.enabled : !template.enabled))
      .filter(
        (template) =>
          !needle ||
          template.name.toLowerCase().includes(needle) ||
          template.reportId.includes(needle),
      );
  }, [templates.data?.items, status, keyword]);
  const paged = filtered.slice((page - 1) * pageSize, page * pageSize);

  async function refresh() {
    await client.invalidateQueries({ queryKey: printKeys._def });
  }

  async function publish(template: PrintTemplate) {
    setBusyId(template.id);
    try {
      const result = await publishPrintTemplate(template.id);
      message.success(copy.publishDone(result.version));
      await refresh();
    } catch (caught) {
      message.error(`${copy.publishFailed}：${printErrorText(caught)}`);
    } finally {
      setBusyId(null);
    }
  }

  async function toggle(template: PrintTemplate, next: boolean) {
    setBusyId(template.id);
    try {
      await updatePrintTemplate(template.id, { enabled: next });
      message.success(next ? copy.enabledDone : copy.disabledDone);
      await refresh();
    } catch (caught) {
      message.error(printErrorText(caught));
    } finally {
      setBusyId(null);
    }
  }

  const columns = [
    {
      title: copy.columns.name,
      key: 'name',
      width: 190,
      render: (_: unknown, template: PrintTemplate) => (
        <div className="wms-print-cell-stack">
          <Typography.Text strong>{template.name}</Typography.Text>
          <Typography.Text type="secondary" className="wms-print-report-id">
            {copy.reportIdLine(template.reportId)}
          </Typography.Text>
        </div>
      ),
    },
    {
      title: copy.columns.button,
      key: 'button',
      width: 150,
      render: (_: unknown, template: PrintTemplate) => (
        <div className="wms-print-cell-stack">
          <span>{template.buttonLabel}</span>
          <Typography.Text type="secondary">{template.purpose}</Typography.Text>
        </div>
      ),
    },
    {
      title: copy.columns.owner,
      key: 'owner',
      width: 130,
      render: (_: unknown, template: PrintTemplate) => (
        <Space size={4} wrap>
          <span>{template.ownerName ?? copy.common}</span>
          <Tag className="wms-print-template-tag">
            {template.ownerScope === 'owner' ? copy.ownerOnly : copy.common}
          </Tag>
        </Space>
      ),
    },
    {
      title: copy.columns.format,
      key: 'format',
      width: 120,
      render: (_: unknown, template: PrintTemplate) => copy.paperFormat(template.paper, formatLabel(template.outputFormat)),
    },
    {
      title: copy.columns.version,
      key: 'version',
      width: 120,
      render: (_: unknown, template: PrintTemplate) =>
        template.published && template.publishedVersion ? (
          <div className="wms-print-cell-stack">
            <span>{copy.published(template.publishedVersion)}</span>
            {template.publishedAt && (
              <Typography.Text type="secondary">{listTime(template.publishedAt)}</Typography.Text>
            )}
          </div>
        ) : (
          <Tag>{copy.notPublished}</Tag>
        ),
    },
    {
      title: copy.columns.status,
      key: 'status',
      width: 70,
      render: (_: unknown, template: PrintTemplate) => (
        <Tag color={template.enabled ? 'success' : 'default'}>
          {template.enabled ? copy.enabled : copy.disabled}
        </Tag>
      ),
    },
    {
      title: copy.columns.actions,
      key: 'actions',
      width: 170,
      render: (_: unknown, template: PrintTemplate) => {
        if (!admin)
          return (
            <Button type="link" size="small" onClick={() => setDrawer({ mode: 'view', template })}>
              {copy.view}
            </Button>
          );
        return (
          <Space size={0} wrap>
            <Button type="link" size="small" onClick={() => setDrawer({ mode: 'edit', template })}>
              {copy.edit}
            </Button>
            {!template.published && (
              <Popconfirm
                title={copy.publishConfirm}
                okText={copy.publish}
                cancelText={copy.cancel}
                onConfirm={() => void publish(template)}
              >
                <Button type="link" size="small" loading={busyId === template.id}>
                  {copy.publish}
                </Button>
              </Popconfirm>
            )}
            {template.published &&
              (template.enabled ? (
                <Popconfirm
                  title={copy.disableConfirm}
                  okText={copy.disable}
                  cancelText={copy.cancel}
                  onConfirm={() => void toggle(template, false)}
                >
                  <Button type="link" size="small" loading={busyId === template.id}>
                    {copy.disable}
                  </Button>
                </Popconfirm>
              ) : (
                <Button
                  type="link"
                  size="small"
                  loading={busyId === template.id}
                  onClick={() => void toggle(template, true)}
                >
                  {copy.enable}
                </Button>
              ))}
          </Space>
        );
      },
    },
  ];

  return (
    <div data-testid="print-templates-tab">
      {admin && <ConnectionBar />}
      {!admin && (
        <>
          <Alert type="info" showIcon title={printCopy.config.readOnlyNote} className="wms-print-note" />
          <Typography.Paragraph type="secondary" className="wms-print-note">
            {copy.ownerFilterHint}
          </Typography.Paragraph>
        </>
      )}
      <div className="wms-print-table-card">
        <div className="wms-print-table-toolbar">
          <Space wrap size={8}>
            <Select
              aria-label={copy.filterButton}
              style={{ width: 180 }}
              value={buttonKey}
              onChange={(value) => {
                setButtonKey(value);
                setPage(1);
              }}
              options={[
                { value: '', label: copy.filterButtonAll },
                ...(buttons.data?.items ?? []).map((item) => ({
                  value: item.key,
                  label: `${item.label} · ${item.actionLabel}`,
                })),
              ]}
            />
            <Select
              aria-label={copy.filterOwner}
              style={{ width: 170 }}
              value={ownerCode}
              onChange={(value) => {
                setOwnerCode(value);
                setPage(1);
              }}
              options={[
                { value: '', label: copy.filterOwnerAll },
                ...owners.map((owner) => ({
                  value: owner.code,
                  label: owner.active ? owner.name : `${owner.name}（已停用）`,
                })),
              ]}
            />
            <Select
              aria-label={copy.filterStatus}
              style={{ width: 130 }}
              value={status}
              onChange={(value) => {
                setStatus(value as 'all' | 'enabled' | 'disabled');
                setPage(1);
              }}
              options={statusOptions()}
            />
            <Input
              aria-label={copy.filterKeyword}
              placeholder={copy.filterKeywordPlaceholder}
              style={{ width: 220 }}
              value={keyword}
              allowClear
              onChange={(event) => {
                setKeyword(event.target.value);
                setPage(1);
              }}
            />
          </Space>
          {admin && (
            <Button
              type="primary"
              data-testid="print-template-add"
              onClick={() => setDrawer({ mode: 'new', template: null })}
            >
              {copy.add}
            </Button>
          )}
        </div>
        {templates.error && !templates.data ? (
          <div className="wms-print-table-error">
            <RequestError error={templates.error} title={copy.loadFailed} retry={() => void templates.refetch()} />
          </div>
        ) : (
          <Table<PrintTemplate>
            rowKey="id"
            size="middle"
            loading={templates.isLoading && !templates.data}
            dataSource={paged}
            columns={columns}
            scroll={{ x: 950 }}
            data-testid="print-templates-table"
            locale={{
              emptyText: (
                <Empty
                  description={admin ? copy.empty : copy.emptyOperator}
                  image={Empty.PRESENTED_IMAGE_SIMPLE}
                >
                  {admin && <Typography.Text type="secondary">{copy.emptyHint}</Typography.Text>}
                </Empty>
              ),
            }}
            pagination={{
              current: page,
              pageSize,
              total: filtered.length,
              showSizeChanger: true,
              pageSizeOptions: ['10', '20', '50'],
              showTotal: (total) => `共 ${total} 条`,
              onChange: (nextPage, nextSize) => {
                setPage(nextPage);
                setPageSize(nextSize);
              },
            }}
          />
        )}
      </div>
      {drawer && (
        <TemplateDrawer
          open
          mode={drawer.mode}
          template={drawer.template}
          owners={owners}
          onClose={() => setDrawer(null)}
          onSaved={() => void refresh()}
        />
      )}
    </div>
  );
}
