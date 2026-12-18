import type { ReactNode } from 'react';
import { Descriptions, Skeleton } from 'antd';
import { listTime, type AccountingPeriodDetail } from '@wms/contracts';
import { RequestError } from '../../components/RequestError';
import { SectionTitle, StatusTag } from '../../components/ui';
import { spacing } from '../../theme/design-tokens';
import { periodCopy as t } from './copy';
import { PendingDocuments } from './pending-documents';
import { SnapshotRecords } from './snapshot-records';
import { periodStatus } from './period-status';

interface Props {
  period: string;
  detail: AccountingPeriodDetail | undefined;
  loading: boolean;
  error: unknown;
  retry: () => unknown;
  actions?: ReactNode;
}

/** 选中月份的详情：状态与重开信息、待确认单据（关账拦截原因）、全部关账记录；关账/重开在详情头部。 */
export function PeriodDetail({ period, detail, loading, error, retry, actions }: Props) {
  return (
    <section className="period-detail" data-testid="period-detail" style={{ display: 'grid', gap: spacing[16] }}>
      <div className="period-detail-header">
        <SectionTitle title={t.detail.title(period)} />
        {actions}
      </div>
      {error ? (
        <RequestError error={error} retry={retry} />
      ) : detail ? (
        <>
          <Descriptions column={{ xs: 1, sm: 1, md: 2 }} size="small" items={summaryItems(detail)} />
          <PendingDocuments pending={detail.pendingDocuments} loading={loading} testId="period-pending" />
          <SnapshotRecords records={detail.snapshots} loading={loading} />
        </>
      ) : (
        <Skeleton active paragraph={{ rows: 4 }} />
      )}
    </section>
  );
}

function summaryItems(detail: AccountingPeriodDetail) {
  const status = periodStatus(detail.status);
  return [
    { key: 'status', label: t.detail.status, children: <StatusTag status={status.text} type={status.type} /> },
    { key: 'version', label: t.detail.version, children: t.detail.versionValue(detail.version) },
    {
      key: 'closedAt',
      label: t.detail.closedAt,
      children: detail.closedAt ? listTime(detail.closedAt) : t.dash,
    },
    { key: 'closedBy', label: t.detail.closedBy, children: detail.closedBy ?? t.dash },
    {
      key: 'reopenedAt',
      label: t.detail.reopenedAt,
      children: detail.reopenedAt ? listTime(detail.reopenedAt) : t.dash,
    },
    { key: 'reopenedBy', label: t.detail.reopenedBy, children: detail.reopenedBy ?? t.dash },
    { key: 'reopenReason', label: t.detail.reopenReason, children: detail.reopenReason ?? t.dash },
  ];
}
