import { useState } from 'react';
import dayjs from 'dayjs';
import { WarningOutlined } from '@ant-design/icons';
import { useLocation, useSearchParams } from '@umijs/max';
import { Alert, Button } from 'antd';
import {
  PageContainer,
  ProForm,
  ProFormDatePicker,
  ProFormSelect,
  ProFormText,
  ProTable,
  QueryFilter,
} from '@ant-design/pro-components';
import {
  exceptionPackageReasonSchema,
  exceptionPackageReasonLabels,
  shanghaiToday,
  type ExceptionPackageRow,
} from '@wms/contracts';
import { fontSize, spacing } from '../../theme/design-tokens';
import { EmptyState } from '../../components/ui';
import { RequestError } from '../../components/RequestError';
import { PageDataSkeleton } from '../../components/loading/page-data-skeleton';
import { MasterSelect } from '../master-data/select';
import { useIsAdmin } from '../auth/role-gate';
import { exceptionColumns } from './columns';
import { CreateExceptionPackageDrawer } from './create-drawer';
import { VoidExceptionPackageDrawer } from './void-drawer';
import { useExceptionPackages } from './keys';
import { exceptionPageCopy as copy } from './copy';

const PAGE_SIZES = [20, 50, 100, 200];
const DEFAULT_PAGE_SIZE = '20';
const SORT_FIELDS = { businessDate: 'date', packages: 'packages' } as const;

function defaultDateFrom(today: string): string {
  return `${today.slice(0, 7)}-01`;
}

function listParams(search: string) {
  const today = shanghaiToday();
  const params: Record<string, string> = {
    page: '1',
    pageSize: DEFAULT_PAGE_SIZE,
    sortBy: 'date',
    direction: 'desc',
    dateFrom: defaultDateFrom(today),
    dateTo: today,
  };
  for (const [key, value] of new URLSearchParams(search)) params[key] = value;
  return params;
}

const nonEmpty = (values: Record<string, unknown>): Record<string, string> =>
  Object.fromEntries(
    Object.entries(values)
      .filter(([, value]) => value !== undefined && value !== null && value !== '')
      .map(([key, value]) => [key, String(value)]),
  );

export function ExceptionPackageList() {
  const location = useLocation();
  const [, setSearch] = useSearchParams();
  const params = listParams(location.search);
  const query = useExceptionPackages(params);
  const admin = useIsAdmin();
  const [creating, setCreating] = useState(false);
  const [voiding, setVoiding] = useState<ExceptionPackageRow | null>(null);
  const filters = Object.fromEntries(
    Object.entries(params).filter(([key]) => !['page', 'pageSize', 'sortBy', 'direction'].includes(key)),
  );
  const filterInitial = {
    ...filters,
    dateFrom: filters.dateFrom ? dayjs(filters.dateFrom) : undefined,
    dateTo: filters.dateTo ? dayjs(filters.dateTo) : undefined,
  };
  const sortOrder =
    params.sortBy === 'packages'
      ? params.direction === 'asc'
        ? 'ascend'
        : 'descend'
      : params.sortBy === 'date'
        ? params.direction === 'asc'
          ? 'ascend'
          : 'descend'
        : null;
  return (
    <PageContainer
      title={
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: spacing[4] }}>
          <WarningOutlined style={{ fontSize: fontSize.cardTitle }} />
          {copy.pageTitle}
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
      <Alert type="info" showIcon title={copy.hint} />
      <QueryFilter
        initialValues={filterInitial}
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
        <ProForm.Item name="ownerCode" label={copy.filterOwner}>
          <MasterSelect catalog="owners" />
        </ProForm.Item>
        <ProFormText
          name="productKeyword"
          label={copy.filterProduct}
          placeholder={copy.filterProductPlaceholder}
        />
        <ProFormSelect
          name="reason"
          label={copy.filterReason}
          placeholder={copy.allReasons}
          options={exceptionPackageReasonSchema.options.map((value) => ({
            value,
            label: exceptionPackageReasonLabels[value],
          }))}
        />
        <ProFormSelect
          name="status"
          label={copy.filterStatus}
          placeholder={copy.allStatuses}
          options={[
            { value: 'active', label: copy.statusActive },
            { value: 'voided', label: copy.statusVoided },
          ]}
        />
      </QueryFilter>
      {query.error ? (
        <RequestError error={query.error} retry={query.refetch} title={copy.loadFailed} />
      ) : query.isPending ? (
        <PageDataSkeleton />
      ) : (
        <>
          <ProTable<ExceptionPackageRow>
            rowKey="id"
            headerTitle={copy.listTitle}
            columns={exceptionColumns(setVoiding, admin).map((column) => {
              if (column.dataIndex === 'businessDate')
                return { ...column, sortOrder: params.sortBy === 'date' ? sortOrder : null };
              if (column.dataIndex === 'packages')
                return { ...column, sortOrder: params.sortBy === 'packages' ? sortOrder : null };
              return column;
            })}
            dataSource={query.data?.items ?? []}
            loading={query.isFetching}
            search={false}
            options={false}
            scroll={{ x: 1720 }}
            onChange={(pagination, _filters, sorter) => {
              const current = Array.isArray(sorter) ? sorter[0] : sorter;
              const field = current?.field === undefined ? undefined : String(current.field);
              const order = current?.order;
              const nextSort = order && field && field in SORT_FIELDS
                ? { sortBy: SORT_FIELDS[field as keyof typeof SORT_FIELDS], direction: order === 'ascend' ? 'asc' : 'desc' }
                : { sortBy: 'date', direction: 'desc' };
              const nextSize = pagination.pageSize ?? Number(params.pageSize) ?? Number(DEFAULT_PAGE_SIZE);
              const nextPage = pagination.current ?? 1;
              const patch: Record<string, string> = {
                ...filters,
                ...nextSort,
                pageSize: String(nextSize),
                page: String(nextPage),
              };
              if (nextSize !== Number(params.pageSize)) patch.page = '1';
              setSearch(patch);
            }}
            pagination={{
              current: Number(params.page),
              pageSize: Number(params.pageSize),
              total: query.data?.total,
              showSizeChanger: true,
              pageSizeOptions: PAGE_SIZES.map(String),
              showTotal: (count) => copy.total(count),
              onChange: (page, pageSize) =>
                setSearch({
                  ...filters,
                  sortBy: params.sortBy ?? 'date',
                  direction: params.direction ?? 'desc',
                  page: String(page),
                  pageSize: String(pageSize),
                }),
            }}
            locale={{
              emptyText: (
                <EmptyState
                  description={
                    Object.keys(filters).length > 2 ? copy.emptyFiltered : copy.emptyList
                  }
                />
              ),
            }}
          />
          <p data-testid="exception-summary" style={{ margin: `${spacing[8]} 0 0` }}>
            {copy.summary(query.data?.summary.packages ?? 0)}
          </p>
        </>
      )}
      {creating && <CreateExceptionPackageDrawer onClose={() => setCreating(false)} />}
      {voiding && <VoidExceptionPackageDrawer row={voiding} onClose={() => setVoiding(null)} />}
    </PageContainer>
  );
}
