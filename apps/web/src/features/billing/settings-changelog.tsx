import { useState } from 'react';
import { Alert, Button, Table } from 'antd';
import { RequestError } from '../../components/RequestError';
import { useBillingChangeLog } from './keys';
import { billingCopy as t } from './copy';
import { billingErrorText } from './shared';
import type { ChangeLogEntry } from './schema';

export function SettingsChangeLog({ ownerCode }: { ownerCode: string }) {
  const copy = t.settings.changeLog;
  const [page, setPage] = useState(1);
  const pageSize = 20;
  const query = useBillingChangeLog({ ownerCode, page, pageSize });
  return (
    <div className="billing-stack" data-testid="settings-changelog">
      <span className="billing-hint">{t.settings.sectionHints.changelog}</span>
      {query.isError ? (
        <RequestError
          error={query.error}
          title={billingErrorText(query.error, t.common.loadFailed)}
          action={<Button size="small" onClick={() => void query.refetch()}>{t.common.retry}</Button>}
        />
      ) : null}
      {query.data && query.data.items.length === 0 ? (
        <Alert type="info" showIcon title={copy.pageEmpty} />
      ) : (
        <Table<ChangeLogEntry>
          size="small"
          rowKey="id"
          loading={query.isLoading}
          scroll={{ x: 820 }}
          dataSource={query.data?.items ?? []}
          locale={{ emptyText: query.isLoading ? t.common.loading : copy.empty }}
          pagination={{
            current: query.data?.page ?? page,
            pageSize: query.data?.pageSize ?? pageSize,
            total: query.data?.total ?? 0,
            showSizeChanger: false,
            showTotal: (total) => `共 ${total} 条`,
            onChange: setPage,
          }}
          columns={[
            { title: copy.columns.time, dataIndex: 'createdAt', width: 180 },
            { title: copy.columns.actor, dataIndex: 'actor', width: 100 },
            { title: copy.columns.action, dataIndex: 'actionLabel', width: 150 },
            {
              title: copy.columns.target,
              key: 'target',
              render: (_, row) => (
                <div className="billing-agent-note">
                  <span className="billing-agent-note-main">{row.targetNo || row.summary || '—'}</span>
                  {row.targetNo && row.summary ? <span className="billing-muted">{row.summary}</span> : null}
                </div>
              ),
            },
            { title: copy.columns.reason, dataIndex: 'reason', width: 180, render: (value: string | null) => value || '—' },
          ]}
          data-testid="changelog-table"
        />
      )}
    </div>
  );
}
