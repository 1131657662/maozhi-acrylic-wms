import type { ReactNode } from 'react';
import { Space, Table, Typography } from 'antd';
import type { TableProps } from 'antd';
import {
  knownStatus,
  statusText,
  tonnes,
  tripStatusLabels,
  type AccountingPeriodCarryoverOrder,
  type AccountingPeriodPending,
  type AccountingPeriodUnpostedPendingItem,
  type AccountingPeriodUnpostedSession,
  type AccountingPeriodUnpostedTrip,
  type StockAsOfPendingInbound,
  type TripStatus,
} from '@wms/contracts';
import { EmptyState, SectionTitle, StatusTag, type StatusTagType } from '../../components/ui';
import { HintTooltip } from '../../components/HintTooltip';
import { spacing } from '../../theme/design-tokens';
import { PERIOD_UI, periodCopy as t } from './copy';

type Columns<Row> = TableProps<Row>['columns'];

const inboundColumns: Columns<StockAsOfPendingInbound> = [
  { title: t.pendingColumns.inboundNo, dataIndex: 'documentNo', width: 180 },
  { title: t.pendingColumns.date, width: 130, render: (_, row) => dateCell(row) },
  { title: t.pendingColumns.warehouse, dataIndex: 'warehouseName', width: 140 },
  { title: t.pendingColumns.owner, dataIndex: 'ownerName', width: 140 },
  { title: t.pendingColumns.packages, dataIndex: 'packages', width: 90, align: 'right' },
  {
    title: t.pendingColumns.weight,
    dataIndex: 'weightGrams',
    width: 110,
    align: 'right',
    render: (_, row) => tonnes(row.weightGrams),
  },
];

const tripColumns: Columns<AccountingPeriodUnpostedTrip> = [
  { title: t.pendingColumns.outboundNo, dataIndex: 'documentNo', width: 180 },
  { title: t.pendingColumns.tripNo, dataIndex: 'tripNo', width: 80, align: 'right' },
  {
    title: t.pendingColumns.outboundStatus,
    width: 110,
    render: (_, row) => <TripStatusTag status={row.status} />,
  },
  { title: t.pendingColumns.date, width: 130, render: (_, row) => dateCell(row) },
  { title: t.pendingColumns.warehouse, dataIndex: 'warehouseName', width: 140 },
  { title: t.pendingColumns.owner, dataIndex: 'ownerName', width: 140 },
  { title: t.pendingColumns.packages, dataIndex: 'packages', width: 90, align: 'right' },
  {
    title: t.pendingColumns.weight,
    dataIndex: 'weightGrams',
    width: 110,
    align: 'right',
    render: (_, row) => tonnes(row.weightGrams),
  },
];

const pendingItemColumns: Columns<AccountingPeriodUnpostedPendingItem> = [
  { title: t.pendingColumns.outboundNo, dataIndex: 'documentNo', width: 180 },
  { title: t.pendingColumns.tripNo, dataIndex: 'tripNo', width: 80, align: 'right' },
  { title: t.pendingColumns.product, dataIndex: 'productName', width: 180 },
  { title: t.pendingColumns.date, width: 130, render: (_, row) => dateCell(row) },
  { title: t.pendingColumns.warehouse, dataIndex: 'warehouseName', width: 140 },
  { title: t.pendingColumns.owner, dataIndex: 'ownerName', width: 140 },
  { title: t.pendingColumns.packages, dataIndex: 'packages', width: 90, align: 'right' },
  {
    title: t.pendingColumns.weight,
    dataIndex: 'weightGrams',
    width: 110,
    align: 'right',
    render: (_, row) => tonnes(row.weightGrams),
  },
];

const sessionColumns: Columns<AccountingPeriodUnpostedSession> = [
  { title: t.pendingColumns.outboundNo, dataIndex: 'documentNo', width: 180 },
  { title: t.pendingColumns.tripNo, dataIndex: 'tripNo', width: 80, align: 'right' },
  { title: t.pendingColumns.sessionAttempt, dataIndex: 'attemptNo', width: 90, align: 'right' },
  { title: t.pendingColumns.date, width: 130, render: (_, row) => dateCell(row) },
  { title: t.pendingColumns.warehouse, dataIndex: 'warehouseName', width: 140 },
  { title: t.pendingColumns.owner, dataIndex: 'ownerName', width: 140 },
];

const carryoverColumns: Columns<AccountingPeriodCarryoverOrder> = [
  { title: t.pendingColumns.carryoverNo, dataIndex: 'documentNo', width: 180 },
  {
    title: t.pendingColumns.carryoverStatus,
    width: 110,
    render: (_, row) => (
      <StatusTag
        status={statusText(row.status, 'outbound')}
        type={(knownStatus(row.status, 'outbound')?.color as StatusTagType) ?? 'default'}
      />
    ),
  },
  { title: t.pendingColumns.date, width: 130, render: (_, row) => dateCell(row) },
  { title: t.pendingColumns.warehouse, dataIndex: 'warehouseName', width: 140 },
  { title: t.pendingColumns.owner, dataIndex: 'ownerName', width: 140 },
  { title: t.pendingColumns.carryoverPackages, dataIndex: 'packages', width: 110, align: 'right' },
  {
    title: t.pendingColumns.carryoverWeight,
    dataIndex: 'weightGrams',
    width: 110,
    align: 'right',
    render: (_, row) => tonnes(row.weightGrams),
  },
];

/** 关账前必须处理的四类 unposted 与只提示的 carryover；期间详情与关账拦截弹窗共用。 */
export function PendingDocuments({
  pending,
  loading,
  testId,
}: {
  pending: AccountingPeriodPending;
  loading: boolean;
  testId: string;
}) {
  return (
    <Space className="period-pending" orientation="vertical" size={16} style={{ width: '100%' }}>
      <PendingSection
        title={t.columns.unposted}
        total={pending.unposted.total}
        truncated={
          pending.unposted.inbound.truncated ||
          pending.unposted.outboundTrips.truncated ||
          pending.unposted.pendingItems.truncated ||
          pending.unposted.openSessions.truncated
        }
        testId={`${testId}-unposted`}
      >
        <Space orientation="vertical" size={12} style={{ width: '100%' }}>
          <SubSection title={t.detail.pendingInbound} page={pending.unposted.inbound} testId={`${testId}-inbound`}>
            <Table<StockAsOfPendingInbound>
              rowKey="documentNo"
              dataSource={pending.unposted.inbound.items}
              loading={loading}
              size="small"
              pagination={false}
              scroll={{ x: 'max-content' }}
              locale={{ emptyText: <EmptyState description={t.detail.pendingEmpty} /> }}
              columns={inboundColumns}
            />
          </SubSection>
          <SubSection title={t.detail.pendingOutbound} page={pending.unposted.outboundTrips} testId={`${testId}-outbound`}>
            <Table<AccountingPeriodUnpostedTrip>
              rowKey={(row, index) => `${row.documentNo}-${row.tripNo}-${index ?? 0}`}
              dataSource={pending.unposted.outboundTrips.items}
              loading={loading}
              size="small"
              pagination={false}
              scroll={{ x: 'max-content' }}
              locale={{ emptyText: <EmptyState description={t.detail.pendingEmpty} /> }}
              columns={tripColumns}
            />
          </SubSection>
          <SubSection title={t.detail.pendingItems} page={pending.unposted.pendingItems} testId={`${testId}-pending-items`}>
            <Table<AccountingPeriodUnpostedPendingItem>
              rowKey={(row, index) =>
                `${row.documentNo}-${row.tripNo ?? 0}-${row.productName}-${row.packages}-${row.weightGrams}-${index ?? 0}`
              }
              dataSource={pending.unposted.pendingItems.items}
              loading={loading}
              size="small"
              pagination={false}
              scroll={{ x: 'max-content' }}
              locale={{ emptyText: <EmptyState description={t.detail.pendingEmpty} /> }}
              columns={pendingItemColumns}
            />
          </SubSection>
          <SubSection title={t.detail.openSessions} page={pending.unposted.openSessions} testId={`${testId}-open-sessions`}>
            <Table<AccountingPeriodUnpostedSession>
              rowKey={(row, index) => `${row.documentNo}-${row.tripNo ?? 0}-${row.attemptNo}-${index ?? 0}`}
              dataSource={pending.unposted.openSessions.items}
              loading={loading}
              size="small"
              pagination={false}
              scroll={{ x: 'max-content' }}
              locale={{ emptyText: <EmptyState description={t.detail.pendingEmpty} /> }}
              columns={sessionColumns}
            />
          </SubSection>
        </Space>
      </PendingSection>
      <PendingSection
        title={t.detail.carryoverTitle}
        total={pending.carryover.count}
        summary={t.detail.carryoverSummary(
          pending.carryover.count,
          pending.carryover.packages,
          tonnes(pending.carryover.weightGrams),
        )}
        truncated={pending.carryover.truncated}
        testId={`${testId}-carryover`}
      >
        <Typography.Paragraph type="secondary" style={{ marginBlock: spacing[8] }}>
          {t.detail.carryoverHint}
        </Typography.Paragraph>
        <Table<AccountingPeriodCarryoverOrder>
          rowKey="documentNo"
          dataSource={pending.carryover.items}
          loading={loading}
          size="small"
          pagination={false}
          scroll={{ x: 'max-content' }}
          locale={{ emptyText: <EmptyState description={t.detail.carryoverEmpty} /> }}
          columns={carryoverColumns}
        />
      </PendingSection>
    </Space>
  );
}

function PendingSection(props: {
  testId: string;
  title: string;
  total: number;
  truncated: boolean;
  summary?: string;
  children: ReactNode;
}) {
  return (
    <section data-testid={props.testId}>
      <SectionTitle
        title={props.title}
        extra={
          <Typography.Text type="secondary" data-testid={`${props.testId}-total`}>
            {props.summary ?? totalText({ total: props.total, truncated: props.truncated })}
            {props.summary && props.truncated ? ` · ${t.detail.pendingTruncated(PERIOD_UI.pendingLimit)}` : ''}
          </Typography.Text>
        }
      />
      {props.children}
    </section>
  );
}

function SubSection(props: {
  testId: string;
  title: string;
  page: { total: number; truncated: boolean };
  children: ReactNode;
}) {
  return (
    <section data-testid={props.testId}>
      <SectionTitle
        title={props.title}
        extra={
          <Typography.Text type="secondary" data-testid={`${props.testId}-total`}>
            {totalText(props.page)}
          </Typography.Text>
        }
      />
      <Typography.Paragraph type="secondary" style={{ marginBlock: spacing[8] }}>
        {t.detail.pendingHint}
      </Typography.Paragraph>
      {props.children}
    </section>
  );
}

function totalText(page: { total: number; truncated: boolean }): string {
  const total = t.detail.pendingTotal(page.total);
  return page.truncated ? `${total} · ${t.detail.pendingTruncated(PERIOD_UI.pendingLimit)}` : total;
}

function dateCell(row: { businessDate?: string | null; effectiveBusinessDate: string }) {
  if (row.businessDate == null) return t.pendingColumns.noDate;
  if (row.businessDate === row.effectiveBusinessDate) return row.effectiveBusinessDate;
  return (
    <HintTooltip title={t.pendingColumns.originalDate(row.businessDate)}>
      <span>{row.effectiveBusinessDate}</span>
    </HintTooltip>
  );
}

function TripStatusTag({ status }: { status: TripStatus }) {
  return <StatusTag status={tripStatusLabels[status]} type="processing" />;
}
