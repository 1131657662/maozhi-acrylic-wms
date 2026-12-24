import type { ReactNode } from 'react';
import { Table, Typography } from 'antd';
import type { TableProps } from 'antd';
import {
  STOCK_AS_OF_PENDING_LIMIT,
  knownStatus,
  statusText,
  tonnes,
  type StockAsOf,
  type StockAsOfPendingInbound,
  type StockAsOfPendingOutbound,
} from '@wms/contracts';
import { EmptyState, SectionTitle, StatusTag, type StatusTagType } from '../../components/ui';
import { HintTooltip } from '../../components/HintTooltip';
import { spacing } from '../../theme/design-tokens';
import { asOfCopy } from './as-of-copy';

type Pending = StockAsOf['pending'];
type Columns<Row> = TableProps<Row>['columns'];

const inboundColumns: Columns<StockAsOfPendingInbound> = [
  { title: '入库单号', dataIndex: 'documentNo', width: 180 },
  { title: '业务日期', dataIndex: 'effectiveBusinessDate', width: 120, render: (_, row) => dateCell(row) },
  { title: '仓库', dataIndex: 'warehouseName', width: 140 },
  { title: '货主', dataIndex: 'ownerName', width: 140 },
  { title: '包数', dataIndex: 'packages', width: 90, align: 'right' },
  { title: '吨数', dataIndex: 'weightGrams', width: 110, align: 'right', render: (_, row) => tonnes(row.weightGrams) },
];

const outboundColumns: Columns<StockAsOfPendingOutbound> = [
  { title: '出库单号', dataIndex: 'documentNo', width: 180 },
  { title: '业务日期', dataIndex: 'effectiveBusinessDate', width: 120, render: (_, row) => dateCell(row) },
  {
    title: '状态',
    dataIndex: 'status',
    width: 110,
    render: (_, row) => (
      <StatusTag
        status={statusText(row.status, 'outbound')}
        type={(knownStatus(row.status, 'outbound')?.color as StatusTagType) ?? 'default'}
      />
    ),
  },
  { title: '仓库', dataIndex: 'warehouseName', width: 140 },
  { title: '货主', dataIndex: 'ownerName', width: 140 },
  { title: '当前待发包数', dataIndex: 'packages', width: 120, align: 'right' },
  {
    title: '当前待发吨数',
    dataIndex: 'weightGrams',
    width: 110,
    align: 'right',
    render: (_, row) => tonnes(row.weightGrams),
  },
];

/** 待确认清单：截止日前还没入账的入库/出库单据，单独列出以免被误当作已入账数量。 */
export function AsOfPendingSection({
  kind,
  pending,
  loading,
}: {
  kind: 'inbound' | 'outbound';
  pending: Pending;
  loading: boolean;
}) {
  if (kind === 'inbound')
    return (
      <PendingSection testId="as-of-pending-inbound" title={asOfCopy.pendingInbound} page={pending.inbound}>
        <Table<StockAsOfPendingInbound>
          rowKey="documentNo"
          dataSource={pending.inbound.items}
          loading={loading}
          size="small"
          scroll={{ x: 760 }}
          pagination={false}
          locale={{ emptyText: <EmptyState description={asOfCopy.pendingEmpty} /> }}
          columns={inboundColumns}
        />
      </PendingSection>
    );
  return (
    <PendingSection testId="as-of-pending-outbound" title={asOfCopy.pendingOutbound} page={pending.outbound}>
      <Typography.Paragraph type="secondary" style={{ marginBlock: spacing[4] }}>
        {asOfCopy.pendingOutboundCurrent}
      </Typography.Paragraph>
      <Table<StockAsOfPendingOutbound>
        rowKey="documentNo"
        dataSource={pending.outbound.items}
        loading={loading}
        size="small"
        scroll={{ x: 900 }}
        pagination={false}
        locale={{ emptyText: <EmptyState description={asOfCopy.pendingEmpty} /> }}
        columns={outboundColumns}
      />
    </PendingSection>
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
        {asOfCopy.pendingNotCounted} · {asOfCopy.pendingHint}
      </Typography.Paragraph>
      {props.children}
    </section>
  );
}

function totalText(page: { total: number; truncated: boolean }): string {
  const total = asOfCopy.pendingTotal(page.total);
  return page.truncated ? `${total} · ${asOfCopy.pendingTruncated(STOCK_AS_OF_PENDING_LIMIT)}` : total;
}

/** 有日期更正时显示更正后的业务日期，并标注原业务日期，避免把真实制单日藏起来。 */
function dateCell(row: { businessDate: string; effectiveBusinessDate: string }) {
  if (row.businessDate === row.effectiveBusinessDate) return row.effectiveBusinessDate;
  return (
    <HintTooltip title={asOfCopy.originalDate(row.businessDate)}>
      <span>{row.effectiveBusinessDate}</span>
    </HintTooltip>
  );
}
