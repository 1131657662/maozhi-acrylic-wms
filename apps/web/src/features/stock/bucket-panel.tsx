import { useMemo, useState } from 'react';
import { ProDescriptions, ProTable } from '@ant-design/pro-components';
import type { TableProps } from 'antd';
import { tonnes, WEB_LIST_DEFAULT_PAGE_SIZE, WEB_LIST_PAGE_SIZES, type StockBucketRow } from '@wms/contracts';
import { RequestError } from '../../components/RequestError';
import { Card, EmptyState, SectionTitle } from '../../components/ui';
import { spacing } from '../../theme/design-tokens';
import { bucketColumns } from './bucket-columns';
import { bucketCopy as copy } from './bucket-copy';
import { BUCKET_SORT_FIELDS, bucketQueryParams, hasBucketFilters, type BucketSortField } from './bucket-params';
import { useStockBuckets } from './use-stock-buckets';
import type { ListParams } from '../web-lists/keys';
import { useIsAdmin } from '../auth/role-gate';
import { BucketAdjustmentDrawer } from './bucket-adjustment-drawer';

type BucketOnChange = NonNullable<TableProps<StockBucketRow>['onChange']>;

const DEFAULT_SORT: BucketSortField = 'warehouseCode';

function effectiveSort(params: { sortBy?: string; direction?: string }): {
  field: BucketSortField;
  direction: 'asc' | 'desc';
} {
  return {
    field: BUCKET_SORT_FIELDS.includes(params.sortBy as BucketSortField)
      ? (params.sortBy as BucketSortField)
      : DEFAULT_SORT,
    direction: params.direction === 'desc' ? 'desc' : 'asc',
  };
}

/**
 * 库存页「件重桶层」视图（P3-3b1）：
 * 只读展示实桶（is_shadow=0），按商品/型号/批号/等级/具体件重/件数/吨展示；
 * 与聚合层小计分开标注，不合并成一行；不提供出库扣桶或库存调整操作。
 */
export function StockBucketPanel({
  params,
  change,
  explicitSort,
  onRoughLocation,
}: {
  params: ListParams;
  change: (patch: ListParams) => void;
  explicitSort: boolean;
  onRoughLocation?: (row: StockBucketRow) => void;
}) {
  const queryParams = useMemo(() => bucketQueryParams(params), [params]);
  const query = useStockBuckets(true, queryParams);
  const admin = useIsAdmin();
  const [adjusting, setAdjusting] = useState<StockBucketRow | null>(null);
  const sort = effectiveSort(params);
  const columns = useMemo(
    () =>
      bucketColumns(
        { field: sort.field, direction: sort.direction, explicit: explicitSort },
        admin ? setAdjusting : undefined,
        onRoughLocation,
      ),
    [sort.field, sort.direction, explicitSort, admin, onRoughLocation],
  );
  const onChange: BucketOnChange = (pagination, _filters, sorter) => {
    const current = Array.isArray(sorter) ? sorter[0] : sorter;
    const field = current?.field === undefined ? undefined : String(current.field);
    const order = current?.order;
    const next = effectiveSort({
      sortBy: order && field ? field : undefined,
      direction: order === 'descend' ? 'desc' : 'asc',
    });
    const patch: ListParams = {};
    if (order !== undefined) {
      if (next.field !== sort.field || next.direction !== sort.direction) {
        patch.sortBy = next.field;
        patch.direction = next.direction;
        patch.page = '1';
      }
    }
    const nextSize = pagination.pageSize ?? Number(params.pageSize) ?? WEB_LIST_DEFAULT_PAGE_SIZE;
    const nextPage = pagination.current ?? Number(params.page) ?? 1;
    if (nextSize !== Number(params.pageSize)) {
      patch.pageSize = String(nextSize);
      patch.page = '1';
    } else if (!patch.page && nextPage !== Number(params.page)) {
      patch.page = String(nextPage);
    }
    if (Object.keys(patch).length) change(patch);
  };
  const summary = query.data?.summary;
  const total = query.data?.total ?? 0;
  const emptyText = hasBucketFilters(params) ? copy.emptyFiltered : copy.empty;

  if (query.error)
    return (
      <section data-testid="stock-bucket-layer" style={{ minWidth: 0 }}>
        <Card title={<SectionTitle title={copy.section} extra={<span>{copy.readonlyTag}</span>} />}>
          <RequestError error={query.error} retry={query.refetch} />
        </Card>
      </section>
    );

  return (
    <section
      data-testid="stock-bucket-layer"
      style={{ display: 'grid', gap: spacing[16], minWidth: 0 }}
    >
      <Card
        title={
          <SectionTitle
            title={copy.section}
            extra={
              <span data-testid="stock-bucket-readonly-tag">
                {copy.readonlyTag} · {copy.rows(total)}
              </span>
            }
          />
        }
      >
        <div style={{ display: 'grid', gap: spacing[8], minWidth: 0 }}>
          <p style={{ margin: 0 }}>{copy.readOnlyHint}</p>
          <ProDescriptions
            column={2}
            title={`${copy.layerBucket} · 当前筛选范围小计（含全部分页）`}
            dataSource={{ pieces: summary?.pieces ?? 0, weightGrams: summary?.weightGrams ?? 0 }}
            columns={[
              {
                title: copy.summaryPieces,
                render: (_, row) => <span data-testid="stock-bucket-summary-pieces">{row.pieces}</span>,
              },
              {
                title: copy.summaryTonnes,
                render: (_, row) => <span data-testid="stock-bucket-summary-tonnes">{tonnes(row.weightGrams)}</span>,
              },
            ]}
          />
          <p data-testid="stock-bucket-shadow-hint" style={{ margin: 0 }}>
            {copy.shadowHint}
          </p>
        </div>
      </Card>
      <div data-testid="stock-bucket-table" style={{ minWidth: 0 }}>
        <ProTable<StockBucketRow>
          rowKey="id"
          columns={columns}
          dataSource={query.data?.items ?? []}
          loading={query.isLoading}
          search={false}
          options={false}
          scroll={{ x: (admin ? 1120 : 1010) + (onRoughLocation ? 450 : 0) }}
          onChange={onChange}
          locale={{ emptyText: <EmptyState description={emptyText} /> }}
          pagination={{
            current: Number(params.page) || 1,
            pageSize: Number(params.pageSize) || WEB_LIST_DEFAULT_PAGE_SIZE,
            total,
            showSizeChanger: true,
            pageSizeOptions: WEB_LIST_PAGE_SIZES.map(String),
            showTotal: (count) => `共 ${count} 条`,
          }}
          tableLayout="fixed"
        />
      </div>
      {adjusting && <BucketAdjustmentDrawer row={adjusting} onClose={() => setAdjusting(null)} />}
    </section>
  );
}
