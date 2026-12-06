import type { MouseEvent } from 'react';
import { Button, Table, Tag, theme } from 'antd';
import { listTime, type AccountingPeriodView } from '@wms/contracts';
import { EmptyState, StatusTag } from '../../components/ui';
import { spacing } from '../../theme/design-tokens';
import { periodCopy as t } from './copy';
import { periodStatus } from './period-status';

interface Props {
  items: AccountingPeriodView[];
  loading: boolean;
  selected: string | undefined;
  select: (period: string) => void;
  close: (row: AccountingPeriodView) => void;
  reopen: (row: AccountingPeriodView) => void;
}

/** 月份列表：状态、待确认数量、关账版本与行内操作；点击行等于「查看」。 */
export function PeriodTable({ items, loading, selected, select, close, reopen }: Props) {
  const { token } = theme.useToken();
  return (
    <Table<AccountingPeriodView>
      data-testid="period-table"
      rowKey="period"
      dataSource={items}
      loading={loading}
      size="small"
      pagination={false}
      tableLayout="fixed"
      locale={{ emptyText: <EmptyState description={t.empty} /> }}
      onRow={(row) => ({
        onClick: () => select(row.period),
        style: {
          cursor: 'pointer',
          ...(row.period === selected ? { background: token.colorFillAlter } : {}),
        },
      })}
      columns={[
        { title: t.columns.period, width: 120, render: (_, row) => <PeriodCell row={row} /> },
        { title: t.columns.status, width: 110, render: (_, row) => <PeriodStatusTag row={row} /> },
        {
          title: t.columns.unposted,
          width: 160,
          align: 'right',
          onHeaderCell: () => ({ style: { whiteSpace: 'nowrap' } }),
          render: (_, row) => <CountCell testId="period-unposted" value={row.unpostedCount} />,
        },
        {
          title: t.columns.carryover,
          width: 160,
          align: 'right',
          onHeaderCell: () => ({ style: { whiteSpace: 'nowrap' } }),
          render: (_, row) => <CountCell testId="period-carryover" value={row.carryoverCount} />,
        },
        {
          title: t.columns.version,
          width: 100,
          align: 'right',
          render: (_, row) => <span data-testid="period-version">{row.version > 0 ? `v${row.version}` : t.dash}</span>,
        },
        {
          title: t.columns.closedAt,
          width: 180,
          render: (_, row) => (
            <span data-testid="period-closed-at">{row.closedAt ? listTime(row.closedAt) : t.dash}</span>
          ),
        },
        {
          title: t.columns.actions,
          width: 200,
          render: (_, row) => <PeriodActions row={row} select={select} close={close} reopen={reopen} />,
        },
      ]}
    />
  );
}

function PeriodCell({ row }: { row: AccountingPeriodView }) {
  return (
    <span style={{ alignItems: 'center', display: 'inline-flex', gap: spacing[4] }}>
      {row.period}
      {row.isCurrent && <Tag data-testid="period-current">{t.currentMonth}</Tag>}
    </span>
  );
}

function PeriodStatusTag({ row }: { row: AccountingPeriodView }) {
  const status = periodStatus(row.status);
  return (
    <span data-testid="period-status">
      <StatusTag status={status.text} type={status.type} />
    </span>
  );
}

function CountCell({ testId, value }: { testId: string; value: number }) {
  return <span data-testid={testId}>{value}</span>;
}

interface ActionsProps {
  row: AccountingPeriodView;
  select: (period: string) => void;
  close: (row: AccountingPeriodView) => void;
  reopen: (row: AccountingPeriodView) => void;
}

function PeriodActions({ row, select, close, reopen }: ActionsProps) {
  const stop = (event: MouseEvent) => event.stopPropagation();
  return (
    <div style={{ display: 'flex', gap: spacing[4] }} onClick={stop}>
      <Button type="link" size="small" onClick={() => select(row.period)}>
        {t.view}
      </Button>
      {row.status === 'closed' ? (
        <Button type="link" size="small" onClick={() => reopen(row)}>
          {t.reopen}
        </Button>
      ) : (
        <Button type="link" size="small" onClick={() => close(row)}>
          {t.close}
        </Button>
      )}
    </div>
  );
}
