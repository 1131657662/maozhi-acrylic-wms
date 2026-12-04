import { useState } from 'react';
import dayjs from 'dayjs';
import { ScheduleOutlined } from '@ant-design/icons';
import { Link, useLocation, useSearchParams } from '@umijs/max';
import { Alert, Button, Tag } from 'antd';
import {
  PageContainer,
  ProForm,
  ProFormDatePicker,
  ProFormSelect,
  ProTable,
  QueryFilter,
  type ProColumns,
} from '@ant-design/pro-components';
import {
  cycleCountStatusLabels,
  cycleTypeLabels,
  listTime,
  type CycleCountRow,
} from '@wms/contracts';
import { fontSize, spacing } from '../../theme/design-tokens';
import { EmptyState } from '../../components/ui';
import { RequestError } from '../../components/RequestError';
import { PageDataSkeleton } from '../../components/loading/page-data-skeleton';
import { MasterSelect } from '../master-data/select';
import { CreateCycleCountDrawer } from './create-drawer';
import { VoidCycleCountDrawer } from './void-drawer';
import { useCycleCountDue, useCycleCounts } from './keys';
import { cyclePageCopy as copy } from './copy';

const PAGE_SIZES = [20, 50, 100, 200];
const DEFAULT_PAGE_SIZE = '20';

function listParams(search: string): Record<string, string> {
  return { page: '1', pageSize: DEFAULT_PAGE_SIZE, ...Object.fromEntries(new URLSearchParams(search)) };
}

const nonEmpty = (values: Record<string, unknown>): Record<string, string> =>
  Object.fromEntries(
    Object.entries(values)
      .filter(([, value]) => value !== undefined && value !== null && value !== '')
      .map(([key, value]) => [key, String(value)]),
  );

function statusTag(status: CycleCountRow['status']) {
  const color = status === 'counting' ? 'warning' : status === 'completed' ? 'success' : 'default';
  return <Tag color={color}>{cycleCountStatusLabels[status]}</Tag>;
}

function scopeText(row: CycleCountRow): string {
  if (row.scopeKind === 'area') return copy.scopeArea(row.scopeArea ?? '—');
  if (row.scopeKind === 'sample') return copy.scopeSample(row.samplePercent ?? 0);
  return `指定商品 · ${row.lineCount} 行`;
}

function columns(onVoid: (row: CycleCountRow) => void): ProColumns<CycleCountRow>[] {
  return [
    {
      title: copy.columns.number,
      dataIndex: 'number',
      width: 210,
      fixed: 'left',
      render: (_, row) => (
        <Link to={`/cycle-counts/${row.id}`} data-testid="cycle-number">
          {row.number}
        </Link>
      ),
    },
    { title: copy.columns.warehouse, dataIndex: 'warehouseName', width: 130 },
    {
      title: copy.columns.layer,
      dataIndex: 'inventoryLayer',
      width: 110,
      render: (_, row) => (
        <Tag color={row.inventoryLayer === 'bucket' ? 'processing' : 'default'}>
          {row.inventoryLayer === 'bucket' ? copy.layerBucket : copy.layerAggregate}
        </Tag>
      ),
    },
    {
      title: copy.columns.cycleType,
      dataIndex: 'cycleType',
      width: 90,
      render: (_, row) => cycleTypeLabels[row.cycleType],
    },
    {
      title: copy.columns.scope,
      dataIndex: 'scopeKind',
      width: 180,
      render: (_, row) => <span data-testid="cycle-scope">{scopeText(row)}</span>,
    },
    { title: copy.columns.businessDate, dataIndex: 'businessDate', width: 120 },
    {
      title: copy.columns.progress,
      dataIndex: 'recordedCount',
      width: 120,
      render: (_, row) => (
        <span data-testid="cycle-progress">
          {copy.progress(row.recordedCount, row.lineCount, row.inventoryLayer === 'bucket' ? '桶' : '行')}
        </span>
      ),
    },
    {
      title: copy.columns.delta,
      dataIndex: 'changedCount',
      width: 100,
      render: (_, row) => (
        <span data-testid="cycle-delta">
          {row.inventoryLayer === 'bucket' ? copy.deltaLine(row.changedCount) : copy.deltaLines(row.changedCount)}
        </span>
      ),
    },
    {
      title: copy.columns.locked,
      dataIndex: 'lockedCellCount',
      width: 100,
      render: (_, row) => copy.lockedCells(row.lockedCellCount),
    },
    {
      title: copy.columns.status,
      dataIndex: 'status',
      width: 100,
      render: (_, row) => statusTag(row.status),
    },
    { title: copy.columns.createdBy, dataIndex: 'createdBy', width: 110 },
    {
      title: copy.columns.createdAt,
      dataIndex: 'createdAt',
      width: 160,
      render: (_, row) => listTime(row.createdAt),
    },
    {
      title: copy.columns.actions,
      key: 'action',
      width: 130,
      fixed: 'right',
      hideInSetting: true,
      render: (_, row) => (
        <>
          <Link to={`/cycle-counts/${row.id}`}>
            {row.status === 'counting' ? copy.continue : copy.view}
          </Link>
          {row.status === 'counting' && (
            <>
              {' '}
              <Button type="link" danger onClick={() => onVoid(row)}>
                {copy.void}
              </Button>
            </>
          )}
        </>
      ),
    },
  ];
}

export function CycleCountList() {
  const location = useLocation();
  const [, setSearch] = useSearchParams();
  const params = listParams(location.search);
  const query = useCycleCounts(params);
  const due = useCycleCountDue();
  const [creating, setCreating] = useState(false);
  const [voiding, setVoiding] = useState<CycleCountRow | null>(null);
  const filters = Object.fromEntries(Object.entries(params).filter(([key]) => !['page', 'pageSize'].includes(key)));
  const overdue = (due.data?.items ?? []).filter((item) => item.overdue);
  return (
    <PageContainer
      title={
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: spacing[4] }}>
          <ScheduleOutlined style={{ fontSize: fontSize.cardTitle }} />
          {copy.title}
        </span>
      }
      className="business-list"
      content={copy.description}
      extra={
        <Button type="primary" onClick={() => setCreating(true)}>
          {copy.create}
        </Button>
      }
    >
      {overdue.map((item) => (
        <Alert
          key={item.warehouseCode}
          type="warning"
          showIcon
          data-testid="cycle-due"
          title={copy.dueTitle(
            item.warehouseName,
            item.lastCountedOn ?? '—',
            item.cycleType ? cycleTypeLabels[item.cycleType] : '—',
          )}
        />
      ))}
      <QueryFilter
        initialValues={{
          ...filters,
          dateFrom: filters.dateFrom ? dayjs(filters.dateFrom) : undefined,
          dateTo: filters.dateTo ? dayjs(filters.dateTo) : undefined,
        }}
        defaultCollapsed={false}
        dateFormatter="string"
        searchText={copy.query}
        resetText={copy.reset}
        onFinish={async (values) => {
          setSearch({ page: '1', pageSize: params.pageSize ?? DEFAULT_PAGE_SIZE, ...nonEmpty(values) });
        }}
        onReset={() => setSearch({ page: '1', pageSize: DEFAULT_PAGE_SIZE })}
      >
        <ProFormDatePicker name="dateFrom" label="起始日期" fieldProps={{ format: 'YYYY-MM-DD' }} />
        <ProFormDatePicker name="dateTo" label="截止日期" fieldProps={{ format: 'YYYY-MM-DD' }} />
        <ProForm.Item name="warehouseCode" label={copy.filterWarehouse}>
          <MasterSelect catalog="warehouses" />
        </ProForm.Item>
        <ProFormSelect
          name="status"
          label={copy.filterStatus}
          placeholder={copy.allStatuses}
          options={Object.entries(cycleCountStatusLabels).map(([value, label]) => ({ value, label }))}
        />
        <ProFormSelect
          name="inventoryLayer"
          label={copy.filterLayer}
          placeholder={copy.allLayers}
          options={[
            { value: 'aggregate', label: copy.layerAggregate },
            { value: 'bucket', label: copy.layerBucket },
          ]}
        />
        <ProFormSelect
          name="cycleType"
          label={copy.filterCycleType}
          placeholder={copy.allCycleTypes}
          options={Object.entries(cycleTypeLabels).map(([value, label]) => ({ value, label }))}
        />
      </QueryFilter>
      {query.error ? (
        <RequestError error={query.error} retry={query.refetch} title={copy.loadFailed} />
      ) : query.isPending ? (
        <PageDataSkeleton />
      ) : (
        <ProTable<CycleCountRow>
          rowKey="id"
          headerTitle={copy.listTitle}
          columns={columns(setVoiding)}
          dataSource={query.data?.items ?? []}
          loading={query.isFetching}
          search={false}
          options={false}
          scroll={{ x: 1860 }}
          pagination={{
            current: Number(params.page),
            pageSize: Number(params.pageSize),
            total: query.data?.total,
            showSizeChanger: true,
            pageSizeOptions: PAGE_SIZES.map(String),
            showTotal: (count) => copy.total(count),
            onChange: (page, pageSize) =>
              setSearch({ ...filters, page: String(page), pageSize: String(pageSize) }),
          }}
          locale={{
            emptyText: (
              <EmptyState description={Object.keys(filters).length ? copy.emptyFiltered : copy.empty} />
            ),
          }}
        />
      )}
      {creating && <CreateCycleCountDrawer onClose={() => setCreating(false)} />}
      {voiding && <VoidCycleCountDrawer row={voiding} onClose={() => setVoiding(null)} />}
    </PageContainer>
  );
}
