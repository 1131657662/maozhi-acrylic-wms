import { AuditOutlined } from '@ant-design/icons';
import { fontSize, spacing } from '../../theme/design-tokens';
import { businessCopy } from '../../business-copy';
import { useQuery } from '@tanstack/react-query';
import { Link, useLocation, useSearchParams } from '@umijs/max';
import { Button, Tag } from 'antd';
import {
  PageContainer,
  ProTable,
  QueryFilter,
  ProFormSelect,
  ProFormText,
  type ProColumns,
} from '@ant-design/pro-components';
import { listTime, stocktakeCopy, type PublicStocktake } from '@wms/contracts';
import { stocktakeKeys } from './keys';
import { StocktakeQueryState } from './query-state';
import { internalDestination } from '../outbound/list-route';
import '../../components/BusinessList/style.css';

export const stocktakeStatus = { counting: '进行中 · 仓库暂停确认', completed: '已回写完成', voided: '已作废' };
const DEFAULT_PAGE_SIZE = '20';
const layerLabel = (layer: PublicStocktake['inventoryLayer']) =>
  layer === 'bucket' ? stocktakeCopy.layerBucket : stocktakeCopy.layerAggregate;
const stocktakeColumns = (listReturn: string): ProColumns<PublicStocktake>[] => [
  {
    title: '盘点单号',
    dataIndex: 'number',
    width: 200,
    fixed: 'left',
    render: (_, r) => (
      <Link to={`/stocktakes/${r.id}`} state={{ listReturn }}>
        {r.number}
      </Link>
    ),
  },
  { title: '仓库', dataIndex: 'warehouseName', width: 120 },
  {
    title: stocktakeCopy.layer,
    width: 100,
    render: (_, r) => (
      <Tag color={r.inventoryLayer === 'bucket' ? 'processing' : 'default'}>{layerLabel(r.inventoryLayer)}</Tag>
    ),
  },
  {
    title: stocktakeCopy.mode,
    width: 110,
    render: (_, r) =>
      r.mode === 'open'
        ? stocktakeCopy.open
        : r.visibility === 'hidden'
          ? stocktakeCopy.hidden
          : stocktakeCopy.revealed,
  },
  {
    title: '状态',
    width: 175,
    render: (_, r) => <Tag color={r.status === 'counting' ? 'warning' : 'default'}>{stocktakeStatus[r.status]}</Tag>,
  },
  {
    title: '实盘进度',
    width: 95,
    render: (_, r) =>
      `${r.recordedCount} / ${r.lineCount} ${r.inventoryLayer === 'bucket' ? '桶' : '行'}`,
  },
  { title: '差异行', width: 70, render: (_, r) => (r.visibility === 'visible' ? r.changedCount : '—') },
  { title: businessCopy.stocktakeList1, width: 145, render: (_, r) => listTime(r.snapshotAt) },
  {
    title: '操作',
    width: 65,
    fixed: 'right',
    render: (_, r) => (
      <Link to={`/stocktakes/${r.id}`} state={{ listReturn }}>
        查看
      </Link>
    ),
  },
];
const listParams = (search: string) => ({
  page: '1',
  pageSize: DEFAULT_PAGE_SIZE,
  ...Object.fromEntries(new URLSearchParams(search)),
});
const nonEmpty = (values: Record<string, unknown>): Record<string, string> =>
  Object.fromEntries(
    Object.entries(values)
      .filter(([, value]) => value !== undefined && value !== null && value !== '')
      .map(([key, value]) => [key, String(value)]),
  );
export function StocktakeList() {
  const location = useLocation();
  const [, setSearch] = useSearchParams();
  const params = listParams(location.search);
  const filters = Object.fromEntries(Object.entries(params).filter(([key]) => !['page', 'pageSize'].includes(key)));
  const query = useQuery(stocktakeKeys.list(params));
  const listReturn = internalDestination(location.pathname + location.search + location.hash);
  return (
    <PageContainer
      title={
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: spacing[4] }}>
          <AuditOutlined style={{ fontSize: fontSize.cardTitle }} />
          库存盘点
        </span>
      }
      className="business-list"
      content={businessCopy.stocktakeList2}
      extra={
        <Link to="/stocktakes/new">
          <Button type="primary">新建盘点</Button>
        </Link>
      }
    >
      <QueryFilter
        initialValues={params}
        defaultCollapsed={false}
        onFinish={async (values) => {
          setSearch({ page: '1', pageSize: params.pageSize, ...nonEmpty(values) });
        }}
        onReset={() => setSearch({ page: '1', pageSize: DEFAULT_PAGE_SIZE })}
      >
        <ProFormText name="keyword" label="盘点单号" />
        <ProFormSelect
          name="status"
          label="状态"
          options={Object.entries(stocktakeStatus).map(([value, label]) => ({ value, label }))}
        />
        <ProFormSelect
          name="inventoryLayer"
          label={stocktakeCopy.layer}
          options={[
            { value: 'aggregate', label: stocktakeCopy.layerAggregate },
            { value: 'bucket', label: stocktakeCopy.layerBucket },
          ]}
        />
      </QueryFilter>
      <StocktakeQueryState query={query}>
        <ProTable<PublicStocktake>
          rowKey="id"
          columns={stocktakeColumns(listReturn)}
          dataSource={query.data?.items ?? []}
          headerTitle="盘点记录"
          search={false}
          options={false}
          scroll={{ x: 1080 }}
          loading={query.isFetching}
          locale={{ emptyText: '暂无盘点单，点击“新建盘点”开始。' }}
          pagination={{
            current: Number(params.page),
            pageSize: Number(params.pageSize),
            total: query.data?.total,
            showSizeChanger: true,
            pageSizeOptions: [20, 50, 100, 200],
            onChange: (page, pageSize) =>
              setSearch({ page: String(page), pageSize: String(pageSize), ...nonEmpty(filters) }),
          }}
        />
      </StocktakeQueryState>
    </PageContainer>
  );
}
