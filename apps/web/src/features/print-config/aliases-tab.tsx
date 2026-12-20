import { useMemo, useState } from 'react';
import { App, Button, Empty, Popconfirm, Segmented, Select, Space, Table, Tag, Typography } from 'antd';
import { useQueryClient } from '@tanstack/react-query';
import {
  listTime,
  printAliasObjectTypeLabels,
  type PrintAliasItem,
  type PrintAliasObjectType,
} from '@wms/contracts';
import { RequestError } from '../../components/RequestError';
import { useOwnerDirectory } from '../../components/owner-filter/owner-select';
import { useIsAdmin } from '../auth/role-gate';
import { printCopy } from '../print/copy';
import { printErrorText } from '../print/errors';
import { downloadAliasTemplate, savePrintAlias } from '../print/api';
import { printKeys, usePrintAliases } from '../print/keys';
import { AliasDrawer } from './alias-drawer';
import { AliasImportDrawer } from './alias-import-drawer';

const copy = printCopy.aliases;

export function AliasesTab() {
  const { message } = App.useApp();
  const client = useQueryClient();
  const admin = useIsAdmin();
  const { owners } = useOwnerDirectory();
  const [ownerCode, setOwnerCode] = useState('');
  const [objectType, setObjectType] = useState<PrintAliasObjectType>('warehouse');
  const [page, setPage] = useState(1);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [drawer, setDrawer] = useState<{ item: PrintAliasItem | null } | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const aliases = usePrintAliases({ ownerCode: ownerCode || undefined, objectType }, Boolean(ownerCode));
  const owner = owners.find((item) => item.code === ownerCode);
  const items = useMemo(() => aliases.data?.items ?? [], [aliases.data]);
  const pageSize = 20;
  const paged = items.slice((page - 1) * pageSize, page * pageSize);

  async function refresh() {
    await client.invalidateQueries({ queryKey: printKeys._def });
  }

  async function downloadTemplate() {
    try {
      await downloadAliasTemplate();
    } catch (caught) {
      message.error(`${copy.import.templateDownloadFailed}：${printErrorText(caught)}`);
    }
  }

  async function toggle(item: PrintAliasItem, enabled: boolean) {
    setBusyId(`${item.objectType}:${item.objectCode}`);
    try {
      await savePrintAlias(
        {
          ownerCode: item.ownerCode,
          objectType: item.objectType,
          objectCode: item.objectCode,
          alias: item.alias,
          enabled,
        },
        'update',
      );
      message.success(enabled ? copy.enabledDone : copy.disabledDone);
      await refresh();
    } catch (caught) {
      message.error(printErrorText(caught));
    } finally {
      setBusyId(null);
    }
  }

  const columns = [
    { title: copy.columns.objectName, dataIndex: 'objectName', width: 240 },
    { title: copy.columns.alias, dataIndex: 'alias', width: 200 },
    {
      title: copy.columns.status,
      key: 'status',
      width: 90,
      render: (_: unknown, item: PrintAliasItem) => (
        <Tag color={item.enabled ? 'success' : 'default'}>{item.enabled ? copy.enabled : copy.disabled}</Tag>
      ),
    },
    {
      title: copy.columns.updatedAt,
      key: 'updatedAt',
      width: 160,
      render: (_: unknown, item: PrintAliasItem) => listTime(item.updatedAt),
    },
    ...(admin
      ? [
          {
            title: copy.columns.actions,
            key: 'actions',
            width: 130,
            render: (_: unknown, item: PrintAliasItem) => (
              <Space size={0} wrap>
                <Button type="link" size="small" onClick={() => setDrawer({ item })}>
                  {copy.edit}
                </Button>
                {item.enabled ? (
                  <Popconfirm
                    title={copy.disableConfirm}
                    okText={copy.disable}
                    cancelText={copy.cancel}
                    onConfirm={() => void toggle(item, false)}
                  >
                    <Button
                      type="link"
                      size="small"
                      loading={busyId === `${item.objectType}:${item.objectCode}`}
                    >
                      {copy.disable}
                    </Button>
                  </Popconfirm>
                ) : (
                  <Button
                    type="link"
                    size="small"
                    loading={busyId === `${item.objectType}:${item.objectCode}`}
                    onClick={() => void toggle(item, true)}
                  >
                    {copy.enable}
                  </Button>
                )}
              </Space>
            ),
          },
        ]
      : []),
  ];

  return (
    <div data-testid="print-aliases-tab">
      {!admin && <Typography.Paragraph type="secondary">{copy.operatorNote}</Typography.Paragraph>}
      <div className="wms-print-table-card">
        <div className="wms-print-table-toolbar">
          <Space wrap size={8}>
            <Select
              aria-label={copy.owner}
              style={{ width: 220 }}
              value={ownerCode || undefined}
              placeholder={copy.ownerPlaceholder}
              allowClear
              onChange={(value) => {
                setOwnerCode(value ? String(value) : '');
                setPage(1);
                setDrawer(null);
                setImportOpen(false);
              }}
              options={owners.map((item) => ({
                value: item.code,
                label: item.active ? item.name : `${item.name}（已停用）`,
              }))}
              showSearch
              optionFilterProp="label"
            />
            <Segmented<PrintAliasObjectType>
              aria-label={copy.typeLabel}
              value={objectType}
              onChange={(value) => {
                setObjectType(value);
                setPage(1);
              }}
              options={(['warehouse', 'customer', 'product'] as const).map((value) => ({
                value,
                label: printAliasObjectTypeLabels[value] ?? copy.types[value],
              }))}
            />
          </Space>
          {admin && (
            <Space wrap size={8}>
              <Button onClick={() => void downloadTemplate()}>{copy.downloadTemplate}</Button>
              <Button disabled={!ownerCode} onClick={() => setImportOpen(true)}>
                {copy.importExcel}
              </Button>
              <Button type="primary" disabled={!ownerCode} data-testid="print-alias-add" onClick={() => setDrawer({ item: null })}>
                {copy.add}
              </Button>
            </Space>
          )}
        </div>
        <Typography.Paragraph type="secondary" className="wms-print-note">
          {copy.aliasScopeNote}
        </Typography.Paragraph>
        {!ownerCode ? (
          <div className="wms-print-blank-state" data-testid="print-alias-owner-required">
            <Empty description={copy.ownerRequiredTitle} image={Empty.PRESENTED_IMAGE_SIMPLE}>
              <Typography.Text type="secondary">{copy.ownerRequiredHint}</Typography.Text>
            </Empty>
          </div>
        ) : aliases.error && !aliases.data ? (
          <div className="wms-print-table-error">
            <RequestError error={aliases.error} title={copy.loadFailed} retry={() => void aliases.refetch()} />
          </div>
        ) : (
          <Table<PrintAliasItem>
            rowKey={(item) => `${item.objectType}:${item.objectCode}`}
            size="middle"
            loading={aliases.isLoading && !aliases.data}
            dataSource={paged}
            columns={columns}
            scroll={{ x: 760 }}
            data-testid="print-alias-table"
            locale={{
              emptyText: (
                <Empty description={copy.empty} image={Empty.PRESENTED_IMAGE_SIMPLE}>
                  {admin ? (
                    <Space wrap>
                      <Typography.Text type="secondary">{copy.emptyHint}</Typography.Text>
                      <Button size="small" onClick={() => setDrawer({ item: null })}>
                        {copy.add}
                      </Button>
                      <Button size="small" onClick={() => setImportOpen(true)}>
                        {copy.importExcel}
                      </Button>
                    </Space>
                  ) : (
                    <Typography.Text type="secondary">{copy.emptyOperator}</Typography.Text>
                  )}
                </Empty>
              ),
            }}
            pagination={{
              current: page,
              pageSize,
              total: items.length,
              showSizeChanger: false,
              hideOnSinglePage: true,
              showTotal: (total) => `共 ${total} 条`,
              onChange: setPage,
            }}
          />
        )}
      </div>
      {drawer && ownerCode && (
        <AliasDrawer
          open
          ownerCode={ownerCode}
          objectType={objectType}
          item={drawer.item}
          onClose={() => setDrawer(null)}
          onSaved={() => void refresh()}
        />
      )}
      {importOpen && ownerCode && (
        <AliasImportDrawer
          open
          ownerCode={ownerCode}
          ownerName={owner?.name ?? ''}
          objectType={objectType}
          onClose={() => setImportOpen(false)}
          onSaved={() => void refresh()}
        />
      )}
    </div>
  );
}
