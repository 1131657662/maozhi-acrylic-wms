import type { ReactNode } from 'react';
import { Space, Table, Tooltip, Typography } from 'antd';
import type { TableProps } from 'antd';
import {
  knownStatus,
  statusText,
  tonnes,
  type AccountingPeriodPending,
  type StockAsOfPendingInbound,
  type StockAsOfPendingOutbound,
} from '@wms/contracts';
import { EmptyState, SectionTitle, StatusTag, type StatusTagType } from '../../components/ui';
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

const outboundColumns: Columns<StockAsOfPendingOutbound> = [
  { title: t.pendingColumns.outboundNo, dataIndex: 'documentNo', width: 180 },
  { title: t.pendingColumns.date, width: 130, render: (_, row) => dateCell(row) },
  {
    title: t.pendingColumns.outboundStatus,
    width: 110,
    render: (_, row) => (
      <StatusTag
        status={statusText(row.status, 'outbound')}
        type={(knownStatus(row.status, 'outbound')?.color as StatusTagType) ?? 'default'}
      />
    ),
  },
  { title: t.pendingColumns.warehouse, dataIndex: 'warehouseName', width: 140 },
  { title: t.pendingColumns.owner, dataIndex: 'ownerName', width: 140 },
  { title: t.pendingColumns.outboundPackages, dataIndex: 'packages', width: 100, align: 'right' },
  {
    title: t.pendingColumns.outboundWeight,
    dataIndex: 'weightGrams',
    width: 110,
    align: 'right',
    render: (_, row) => tonnes(row.weightGrams),
  },
];

/** 关账前必须处理的入库/出库单据；期间详情与关账拦截弹窗共用，testId 由调用方区分。 */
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
    <Space orientation="vertical" size={16} style={{ width: '100%' }}>
      <PendingSection title={t.columns.pendingInbound} page={pending.inbound} testId={`${testId}-inbound`}>
        <Table<StockAsOfPendingInbound>
          rowKey="documentNo"
          dataSource={pending.inbound.items}
          loading={loading}
          size="small"
          pagination={false}
          locale={{ emptyText: <EmptyState description={t.detail.pendingEmpty} /> }}
          columns={inboundColumns}
        />
      </PendingSection>
      <PendingSection title={t.columns.pendingOutbound} page={pending.outbound} testId={`${testId}-outbound`}>
        <Table<StockAsOfPendingOutbound>
          rowKey="documentNo"
          dataSource={pending.outbound.items}
          loading={loading}
          size="small"
          pagination={false}
          locale={{ emptyText: <EmptyState description={t.detail.pendingEmpty} /> }}
          columns={outboundColumns}
        />
      </PendingSection>
    </Space>
  );
}

function PendingSection(props: {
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

function dateCell(row: { businessDate: string; effectiveBusinessDate: string }) {
  if (row.businessDate === row.effectiveBusinessDate) return row.effectiveBusinessDate;
  return (
    <Tooltip title={t.pendingColumns.originalDate(row.businessDate)}>
      <span>{row.effectiveBusinessDate}</span>
    </Tooltip>
  );
}
