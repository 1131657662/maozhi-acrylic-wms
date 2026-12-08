import { useNavigate } from '@umijs/max';
import { Button, Skeleton, Table, Tag, Typography } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { cycleTypeLabels, type CycleCountDue } from '@wms/contracts';
import { EmptyState, Card } from '../../components/ui';
import { RequestError } from '../../components/RequestError';
import { fontSize } from '../../theme/design-tokens';
import { useCycleCountDue } from './keys';
import { cyclePageCopy as copy } from './copy';

type DueRow = CycleCountDue['items'][number];

const VISIBLE_ROWS = 6;
const ROW_HEIGHT = 44;

function statusOf(row: DueRow): 'overdue' | 'pending' | 'unscheduled' {
  if (row.nextDueOn === null) return 'unscheduled';
  return row.overdue ? 'overdue' : 'pending';
}

const STATUS_COLOR = { overdue: 'warning', pending: 'default', unscheduled: 'processing' } as const;

export function CycleCountSchedule({ onCreate }: { onCreate: (warehouseCode: string) => void }) {
  const navigate = useNavigate();
  const query = useCycleCountDue();
  const items = query.data?.items ?? [];
  const columns: ColumnsType<DueRow> = [
    {
      title: copy.schedule.warehouse,
      dataIndex: 'warehouseName',
      width: 220,
      ellipsis: true,
      render: (_, row) => <span data-testid="cycle-schedule-warehouse">{row.warehouseName}</span>,
    },
    {
      title: copy.schedule.lastCountedOn,
      dataIndex: 'lastCountedOn',
      width: 132,
      render: (_, row) => row.lastCountedOn ?? '—',
    },
    {
      title: copy.schedule.cycleType,
      dataIndex: 'cycleType',
      width: 100,
      render: (_, row) => (row.cycleType ? cycleTypeLabels[row.cycleType] : '—'),
    },
    {
      title: copy.schedule.nextDueOn,
      dataIndex: 'nextDueOn',
      width: 132,
      render: (_, row) => row.nextDueOn ?? '—',
    },
    {
      title: copy.schedule.status,
      dataIndex: 'overdue',
      width: 104,
      render: (_, row) => {
        const state = statusOf(row);
        return (
          <Tag data-testid="cycle-schedule-status" color={STATUS_COLOR[state]}>
            {copy.scheduleStatus[state]}
          </Tag>
        );
      },
    },
    {
      title: copy.schedule.actions,
      key: 'action',
      width: 88,
      render: (_, row) => (
        <Button
          type="link"
          size="small"
          data-testid="cycle-schedule-create"
          style={{ paddingInline: 0 }}
          onClick={() => onCreate(row.warehouseCode)}
        >
          {copy.scheduleCreate}
        </Button>
      ),
    },
  ];
  return (
    <div className="cycle-schedule">
      <Card
        testId="cycle-schedule"
        title={copy.scheduleTitle}
        extra={
          <Typography.Text type="secondary" style={{ fontSize: fontSize.auxiliary }}>
            {copy.scheduleHint}
          </Typography.Text>
        }
      >
        {query.isPending ? (
          <div data-testid="cycle-schedule-loading">
            <Skeleton active paragraph={{ rows: 3 }} title={false} />
          </div>
        ) : query.error ? (
          <RequestError error={query.error} retry={query.refetch} title="循环盘点日程加载失败" />
        ) : items.length === 0 ? (
          <EmptyState
            description={copy.scheduleEmpty}
            action={
              <Button onClick={() => navigate('/master-data?tab=warehouses')}>{copy.scheduleGo}</Button>
            }
          />
        ) : (
          <Table<DueRow>
            rowKey="warehouseCode"
            size="small"
            columns={columns}
            dataSource={items}
            pagination={false}
            tableLayout="fixed"
            scroll={items.length > VISIBLE_ROWS ? { y: VISIBLE_ROWS * ROW_HEIGHT } : undefined}
            rowClassName="cycle-schedule-row"
          />
        )}
      </Card>
    </div>
  );
}
