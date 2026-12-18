import { Alert, Button, Collapse, Space, Table, Typography, type TableColumnsType } from 'antd';
import { useQuery } from '@tanstack/react-query';
import type { CatalogOwnerOverview, CatalogSpecSummaryResult } from '@wms/contracts';
import { RequestError } from '../../components/RequestError';
import { Card, EmptyState, SectionTitle } from '../../components/ui';
import { spacing } from '../../theme/design-tokens';
import { catalogVersionMatches } from './catalog-query-state';
import { catalogKeys } from './keys';
import {
  catalogQueryCopy as copy,
  CATALOG_QUERY_DEFAULT_PAGE_SIZE,
  CATALOG_QUERY_PAGE_SIZE_OPTIONS,
} from './query-copy';
import { formatCatalogWeight } from './query-display';

type SummaryItem = CatalogSpecSummaryResult['items'][number];

export function CatalogSpecSummary({
  ownerCode,
  overview,
  onRefresh,
  refreshing,
}: {
  ownerCode: string;
  overview: CatalogOwnerOverview;
  onRefresh: () => void | Promise<void>;
  refreshing: boolean;
}) {
  const hasCurrent = Boolean(overview.current);
  const query = useQuery({ ...catalogKeys.specSummary(ownerCode), enabled: hasCurrent });
  const conflict = Boolean(query.data && !catalogVersionMatches(query.data.version, overview));
  const specCount = overview.current?.specCount ?? 0;
  const items = query.data?.items ?? [];
  return (
    <Card testId="catalog-spec-summary">
      <Space orientation="vertical" size={spacing[8]} style={{ width: '100%' }}>
        <SectionTitle title={copy.summaryTitle} />
        <Collapse
          items={[
            {
              key: 'spec-summary',
              label: (
                <Space wrap size={spacing[8]}>
                  <span>展开规格分组（条码数 / 总重量 / 最小 / 最大 / 平均）</span>
                  <Typography.Text type="secondary">
                    {hasCurrent ? copy.summaryHint(specCount) : copy.summaryUnpublishedShort}
                  </Typography.Text>
                </Space>
              ),
              children: (
                <>
                  {!hasCurrent && <EmptyState description={copy.summaryUnpublished} />}
                  {hasCurrent && Boolean(query.error) && (
                    <RequestError
                      type="error"
                      error={query.error}
                      action={<Button onClick={() => void query.refetch()}>{copy.retrySummary}</Button>}
                    />
                  )}
                  {hasCurrent && conflict && (
                    <Alert
                      type="warning"
                      showIcon
                      title={copy.lookupConflict}
                      description={copy.lookupConflictHint}
                      action={
                        <Button loading={refreshing} onClick={() => void onRefresh()}>
                          {copy.refreshAndQuery}
                        </Button>
                      }
                    />
                  )}
                  {hasCurrent && !query.error && !conflict && (
                    <>
                      {query.data && items.length === 0 ? (
                        <EmptyState description={copy.summaryEmpty} />
                      ) : (
                        <SummaryTable
                          items={items}
                          loading={query.isFetching}
                          hasData={Boolean(query.data)}
                        />
                      )}
                    </>
                  )}
                </>
              ),
            },
          ]}
        />
      </Space>
    </Card>
  );
}

function SummaryTable({
  items,
  loading,
  hasData,
}: {
  items: SummaryItem[];
  loading: boolean;
  hasData: boolean;
}) {
  return (
    <Table<SummaryItem>
      rowKey={(row) => row.sourceSpec ?? copy.noSpec}
      columns={summaryColumns()}
      dataSource={items}
      loading={loading}
      locale={{ emptyText: loading || !hasData ? ' ' : undefined }}
      pagination={
        hasData
          ? {
              pageSize: CATALOG_QUERY_DEFAULT_PAGE_SIZE,
              pageSizeOptions: [...CATALOG_QUERY_PAGE_SIZE_OPTIONS],
              showSizeChanger: true,
            }
          : false
      }
    />
  );
}

function summaryColumns(): TableColumnsType<SummaryItem> {
  return [
    {
      title: copy.spec,
      dataIndex: 'sourceSpec',
      render: (spec: string | null) => <span style={{ overflowWrap: 'anywhere' }}>{spec ?? copy.noSpec}</span>,
    },
    { title: copy.barcodeCount, dataIndex: 'barcodeCount', align: 'right' },
    {
      title: copy.totalWeight,
      dataIndex: 'totalWeightGrams',
      align: 'right',
      render: formatCatalogWeight,
    },
    { title: copy.minWeight, dataIndex: 'minWeightGrams', align: 'right', render: formatCatalogWeight },
    { title: copy.maxWeight, dataIndex: 'maxWeightGrams', align: 'right', render: formatCatalogWeight },
    {
      title: copy.averageWeight,
      dataIndex: 'averageWeightGrams',
      align: 'right',
      render: formatCatalogWeight,
    },
  ];
}
