import { AuditOutlined } from '@ant-design/icons';
import { fontSize, lineHeight, spacing } from '../../theme/design-tokens';
import { businessCopy } from '../../business-copy';
import { useQuery } from '@tanstack/react-query';
import { Link, useLocation, useSearchParams } from '@umijs/max';
import { Alert, Button, Progress, Tabs, Tag, Typography } from 'antd';
import {
  PageContainer,
  ProForm,
  ProTable,
  QueryFilter,
  ProFormSelect,
  ProFormText,
  type ProColumns,
} from '@ant-design/pro-components';
import {
  listTime,
  publicStocktakeListSchema,
  stocktakeCopy,
  type PublicStocktake,
} from '@wms/contracts';
import type { z } from 'zod';
import { MasterSelect } from '../master-data/select';
import { stocktakeKeys } from './keys';
import { StocktakeQueryState } from './query-state';
import { internalDestination } from '../outbound/list-route';
import { stocktakePageCopy as copy } from './copy';
import '../../components/BusinessList/style.css';
import './stocktake.css';
import '../../styles/p20-visual.css';

export const stocktakeStatus = { counting: '进行中 · 仓库暂停确认', completed: '已回写完成', voided: '已作废' };
const DEFAULT_PAGE_SIZE = '20';
type Summary = z.infer<typeof publicStocktakeListSchema>['inProgressSummary'];
type SummaryItem = Summary['items'][number];
type Layer = PublicStocktake['inventoryLayer'];

const layerLabel = (layer: Layer) => (layer === 'bucket' ? stocktakeCopy.layerBucket : stocktakeCopy.layerAggregate);
const unitOf = (layer: Layer) => (layer === 'bucket' ? '桶' : '行');
const modeLabel = (row: Pick<PublicStocktake, 'mode' | 'visibility'>) =>
  row.mode === 'open' ? stocktakeCopy.open : row.visibility === 'hidden' ? stocktakeCopy.hidden : stocktakeCopy.revealed;
const summaryModeLabel = (mode: 'open' | 'blind') => (mode === 'open' ? stocktakeCopy.open : stocktakeCopy.blind);

function progressPercent(recorded: number, total: number) {
  if (total <= 0) return 0;
  return Math.min(100, Math.round((recorded / total) * 100));
}

/** 进行中摘要：不受筛选影响，逐仓列示；盲盘未揭示不展示差异。 */
function InProgressSummary({ summary }: { summary: Summary | undefined }) {
  if (!summary) return null;
  if (summary.status === 'unavailable')
    return (
      <div data-testid="stocktake-summary-failed">
        <Alert type="warning" showIcon title={copy.summaryFailed} />
      </div>
    );
  if (summary.items.length === 0) return null;
  return (
    <div data-testid="stocktake-inprogress-summary">
      <div className="stocktake-summary-rows">
        {summary.items.map((item: SummaryItem) => {
          const unit = unitOf(item.inventoryLayer);
          const hidden = item.changedCount === undefined;
          return (
            <div key={item.id} className="stocktake-summary-row" data-testid="stocktake-inprogress-row">
              <div>
                <div className="stocktake-summary-main">
                  <Tag color="warning">进行中</Tag>
                  <Typography.Text strong>{item.warehouseName}</Typography.Text>
                  {item.overdue && (
                    <Tag color="error" data-testid="stocktake-summary-overdue">
                      {copy.summaryOverdue}
                    </Tag>
                  )}
                </div>
                <div className="stocktake-summary-meta">
                  {item.number} ·{' '}
                  {layerLabel(item.inventoryLayer)} · {summaryModeLabel(item.mode)} · {listTime(item.startedAt)} ·{' '}
                  {copy.summaryPaused(item.pausedHours)}
                </div>
              </div>
              <div className="stocktake-summary-progress">
                <span>{copy.summaryProgress(item.recordedCount, item.lineCount, unit)}</span>
                <Progress percent={progressPercent(item.recordedCount, item.lineCount)} size="small" showInfo={false} />
              </div>
              <div className="stocktake-summary-flags">
                <span>{copy.summaryUnrecorded(item.unrecordedCount, unit)}</span>
                <span>{hidden ? copy.summaryBlindHidden : copy.summaryChanged(item.changedCount ?? 0, unit)}</span>
              </div>
              <Link to={`/stocktakes/${item.id}`}>
                <Button size="small">{copy.continueAction}</Button>
              </Link>
            </div>
          );
        })}
      </div>
    </div>
  );
}

const stocktakeColumns = (listReturn: string): ProColumns<PublicStocktake>[] => [
  {
    title: '盘点单号 / 开始时间',
    dataIndex: 'number',
    width: 210,
    fixed: 'left',
    render: (_, r) => (
      <span>
        <Link to={`/stocktakes/${r.id}`} state={{ listReturn }}>
          {r.number}
        </Link>
        <br />
        <Typography.Text type="secondary" style={{ fontSize: fontSize.auxiliary }}>
          {listTime(r.snapshotAt)}
        </Typography.Text>
      </span>
    ),
  },
  {
    title: '仓库',
    dataIndex: 'warehouseName',
    width: 104,
    render: (_, r) => (
      <span style={{ overflowWrap: 'anywhere', whiteSpace: 'normal' }}>{r.warehouseName}</span>
    ),
  },
  {
    title: `${stocktakeCopy.layer} / ${stocktakeCopy.mode}`,
    width: 104,
    render: (_, r) => (
      <span>
        <Tag color={r.inventoryLayer === 'bucket' ? 'processing' : 'default'}>{layerLabel(r.inventoryLayer)}</Tag>
        <br />
        <Typography.Text type="secondary" style={{ fontSize: fontSize.auxiliary }}>
          {modeLabel(r)}
        </Typography.Text>
      </span>
    ),
  },
  {
    title: '实盘进度',
    width: 116,
    render: (_, r) => {
      const unit = unitOf(r.inventoryLayer);
      const remaining = Math.max(r.lineCount - r.recordedCount, 0);
      return (
        <span>
          <span>{copy.progress(r.recordedCount, r.lineCount, unit)}</span>
          <br />
          <Typography.Text type="secondary" style={{ fontSize: fontSize.auxiliary }}>
            {remaining === 0 ? '已全部录入' : copy.remaining(remaining, unit)}
          </Typography.Text>
        </span>
      );
    },
  },
  {
    title: '差异',
    width: 64,
    render: (_, r) =>
      r.visibility === 'visible' ? copy.changedRows(r.changedCount, unitOf(r.inventoryLayer)) : '—',
  },
  {
    title: '状态',
    width: 216,
    render: (_, r) => (
      <span>
        <Tag color={r.status === 'counting' ? 'warning' : 'default'}>{stocktakeStatus[r.status]}</Tag>
        {r.status === 'voided' && (r.closeReason || (r.visibility === 'visible' && r.voidedBy)) && (
          <Typography.Text
            type="secondary"
            data-testid="stocktake-void-summary"
            style={{
              display: 'block',
              fontSize: fontSize.auxiliary,
              lineHeight: `${lineHeight.auxiliary}px`,
              overflowWrap: 'anywhere',
              whiteSpace: 'normal',
            }}
          >
            {copy.voidSummary(
              r.closeReason ?? '—',
              (r.visibility === 'visible' ? r.voidedBy : null) ?? '—',
              r.closedAt ? listTime(r.closedAt) : '—',
            )}
          </Typography.Text>
        )}
      </span>
    ),
  },
  {
    title: '操作',
    width: 92,
    fixed: 'right',
    render: (_, r) => (
      <Link to={`/stocktakes/${r.id}`} state={{ listReturn }}>
        {r.status === 'counting' ? copy.continueAction : r.status === 'voided' ? copy.archiveAction : copy.detailAction}
      </Link>
    ),
  },
];
const listParams = (search: string): Record<string, string> => ({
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
  const tab = (params.status as string | undefined) ?? 'all';
  const changeTab = (key: string) => {
    const next = new URLSearchParams(location.search);
    if (key === 'all') next.delete('status');
    else next.set('status', key);
    next.set('page', '1');
    setSearch(next);
  };
  const total = query.data?.total;
  const countUnavailable = query.data?.countStatus === 'unavailable';
  return (
    <PageContainer
      title={
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: spacing[4] }}>
          <AuditOutlined style={{ fontSize: fontSize.cardTitle }} />
          库存盘点
        </span>
      }
      className="business-list stocktake-page"
      content={businessCopy.stocktakeList2}
      extra={
        <Link to="/stocktakes/new">
          <Button type="primary">新建盘点</Button>
        </Link>
      }
    >
      <InProgressSummary summary={query.data?.inProgressSummary} />
      <QueryFilter
        key={JSON.stringify([params.keyword, params.warehouseCode, params.inventoryLayer, params.status])}
        initialValues={params}
        defaultCollapsed={false}
        onFinish={async (values) => {
          setSearch({ page: '1', pageSize: params.pageSize ?? DEFAULT_PAGE_SIZE, ...nonEmpty(values) });
        }}
        onReset={() => setSearch({ page: '1', pageSize: DEFAULT_PAGE_SIZE })}
      >
        <ProFormText name="keyword" label={copy.filterNumber} />
        <ProForm.Item name="warehouseCode" label={copy.filterWarehouse}>
          <MasterSelect catalog="warehouses" canCreate={false} placeholder={copy.allWarehouses} />
        </ProForm.Item>
        <ProFormSelect
          name="inventoryLayer"
          label={stocktakeCopy.layer}
          placeholder={copy.allLayers}
          options={[
            { value: 'aggregate', label: stocktakeCopy.layerAggregate },
            { value: 'bucket', label: stocktakeCopy.layerBucket },
          ]}
        />
        <ProFormSelect
          name="status"
          label={copy.filterStatus}
          placeholder={copy.allStatuses}
          options={Object.entries(stocktakeStatus).map(([value, label]) => ({ value, label }))}
        />
      </QueryFilter>
      <Tabs
        activeKey={tab}
        onChange={changeTab}
        items={[
          { key: 'all', label: copy.tabs.all },
          { key: 'counting', label: copy.tabs.counting },
          { key: 'completed', label: copy.tabs.completed },
          { key: 'voided', label: copy.tabs.voided },
        ]}
      />
      <StocktakeQueryState query={query}>
        <ProTable<PublicStocktake>
          rowKey="id"
          columns={stocktakeColumns(listReturn)}
          dataSource={query.data?.items ?? []}
          headerTitle="盘点记录"
          search={false}
          options={false}
          // P19 F-DR-05：列宽合计 906，1280 可视 944 时不再产生表格内横滚，固定操作列不遮挡状态/作废摘要。
          scroll={{ x: 906 }}
          loading={query.isFetching}
          locale={{ emptyText: '暂无盘点单，点击“新建盘点”开始。' }}
          pagination={{
            current: Number(params.page),
            pageSize: Number(params.pageSize),
            total,
            showSizeChanger: true,
            pageSizeOptions: [20, 50, 100, 200],
            showTotal: countUnavailable || total === undefined ? undefined : (count) => copy.listTotal(count),
            onChange: (page, pageSize) =>
              setSearch({ page: String(page), pageSize: String(pageSize), ...nonEmpty(filters) }),
          }}
        />
        {countUnavailable && (
          <div data-testid="stocktake-count-unavailable">
            <Alert
              type="warning"
              showIcon
              title={copy.countUnavailable}
              description="总数读取失败，本页仍可继续查看；重试后恢复总数与分页。"
              action={<Button onClick={() => query.refetch()}>{copy.retry}</Button>}
            />
          </div>
        )}
      </StocktakeQueryState>
    </PageContainer>
  );
}
