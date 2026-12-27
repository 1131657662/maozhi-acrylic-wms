import { useMemo, useState } from 'react';
import { ProTable } from '@ant-design/pro-components';
import { Alert, Tag, theme } from 'antd';
import type { TableProps } from 'antd';
import { tonnes, type StockBucketRow, type WebStockQueryRow } from '@wms/contracts';
import { RequestError } from '../../components/RequestError';
import { EmptyState } from '../../components/ui';
import { fontSize, spacing } from '../../theme/design-tokens';
import { useIsAdmin } from '../auth/role-gate';
import { gramsToKilograms } from '../document-lines/measure-format';
import { rowBucketColumns } from './bucket-columns';
import { bucketCopy as bucket } from './bucket-copy';
import { BUCKET_SORT_FIELDS, rowBucketQueryParams, type BucketSortField } from './bucket-params';
import { BucketAdjustmentDrawer } from './bucket-adjustment-drawer';
import { RoughLocationDrawer } from './rough-location/drawer';
import type { RoughLocationTarget } from './rough-location/types';
import { rowBucketScope, type RowBucketSplit } from './stock-row-scope';
import { stockPageCopy } from './stock-copy';
import { useStockRowBuckets } from './use-stock-buckets';

const copy = stockPageCopy.rowDetail;
const PAGE_SIZES = ['50', '100', '200'];
const ROW_TABLE_X = 940;

type BucketOnChange = NonNullable<TableProps<StockBucketRow>['onChange']>;

/**
 * P25 §3.4.5/§3.4.9 行级「件重明细」页签：
 * - 严格当前行范围（rowScope：仓+货主+商品，分行行再加当前行批号/等级/件重）；
 * - 顶部显示当前行范围与服务端 total/summary（桶数/件数/重量），加载/空/失败态不冒充 0；
 * - 仅本页签首次可见且当前行有实桶时请求；无 keepPreviousData，范围/分页/排序变化不显示上一行旧桶；
 * - 分页 50/100/200、现有桶排序字段；管理员可调整件数/更新粗位置，operator 只读；
 * - 写后沿用 useAdjustBucket/useUpdateRoughLocation 的缓存失效与确认/操作锁。
 */
export function StockRowBucketsPanel({
  row,
  split,
}: {
  row: WebStockQueryRow;
  split: RowBucketSplit;
}) {
  const { token } = theme.useToken();
  const admin = useIsAdmin();
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);
  const [sortBy, setSortBy] = useState<BucketSortField>('warehouseCode');
  const [direction, setDirection] = useState<'asc' | 'desc'>('asc');
  const [sortExplicit, setSortExplicit] = useState(false);
  const [adjusting, setAdjusting] = useState<StockBucketRow | null>(null);
  const [roughTarget, setRoughTarget] = useState<RoughLocationTarget | null>(null);
  const scope = useMemo(() => rowBucketScope(row, split), [row, split]);
  const queryParams = useMemo(
    () => (scope ? rowBucketQueryParams({ scope, page, pageSize, sortBy, direction }) : {}),
    [scope, page, pageSize, sortBy, direction],
  );
  const hasBuckets = row.bucket.pieces > 0;
  const query = useStockRowBuckets(Boolean(scope) && hasBuckets, queryParams);
  // 行抽屉专用列（收窄列集、紧凑宽度、数字样式与管理员操作）；复用 bucketColumns 的文案/排序/渲染口径。
  const rowColumns = useMemo(
    () =>
      rowBucketColumns(
        { field: sortBy, direction, explicit: sortExplicit },
        admin ? setAdjusting : undefined,
        admin
          ? (bucketRow) =>
              setRoughTarget({
                layer: 'bucket',
                warehouseCode: row.warehouseCode,
                warehouseName: row.warehouseName,
                ownerCode: row.ownerCode,
                ownerName: row.ownerName,
                productCode: row.productCode,
                productName: row.productName,
                roughArea: bucketRow.roughArea ?? null,
                packagingTrait: bucketRow.packagingTrait ?? null,
                bucket: {
                  batchId: bucketRow.batchId,
                  batchNo: bucketRow.batchNo,
                  grade: bucketRow.grade,
                  pieceWeightGrams: bucketRow.pieceWeightGrams,
                },
              })
          : undefined,
      ),
    [admin, direction, row, sortBy, sortExplicit],
  );
  const onChange: BucketOnChange = (pagination, _filters, sorter) => {
    const active = Array.isArray(sorter) ? sorter[0] : sorter;
    const field = active?.field === undefined || active?.field === null ? undefined : String(active.field);
    if (field && BUCKET_SORT_FIELDS.includes(field as BucketSortField)) {
      if (active?.order) {
        setSortBy(field as BucketSortField);
        setDirection(active.order === 'descend' ? 'desc' : 'asc');
        setSortExplicit(true);
      } else {
        setSortBy('warehouseCode');
        setDirection('asc');
        setSortExplicit(false);
      }
      setPage(1);
    }
    const nextSize = pagination.pageSize ?? pageSize;
    const nextPage = pagination.current ?? page;
    if (nextSize !== pageSize) {
      if (!PAGE_SIZES.includes(String(nextSize))) return;
      setPageSize(nextSize);
      setPage(1);
    } else if (nextPage !== page) {
      setPage(nextPage);
    }
  };
  const splitTags = [];
  if (split === 'batch' || split === 'batch-grade' || split === 'bucket') {
    splitTags.push(copy.rowSplitBatch(row.batchNo ?? bucket.unbatched));
  }
  if (split === 'grade' || split === 'batch-grade' || split === 'bucket') {
    splitTags.push(copy.rowSplitGrade(row.grade ?? bucket.ungraded));
  }
  if (split === 'bucket' && typeof row.pieceWeightGrams === 'number') {
    splitTags.push(copy.rowSplitPiece(gramsToKilograms(row.pieceWeightGrams).toFixed(1)));
  }
  const productLabel = `${row.productName}${row.productModel ? ` · ${row.productModel}` : ''}`;
  return (
    <div data-testid="stock-row-buckets" style={{ display: 'grid', gap: spacing[8], minWidth: 0 }}>
      <div
        data-testid="stock-row-buckets-scope"
        style={{
          background: token.colorFillQuaternary,
          borderRadius: token.borderRadius,
          display: 'grid',
          gap: spacing[4],
          padding: `${spacing[8]} ${spacing[8]}`,
        }}
      >
        <span style={{ fontSize: fontSize.auxiliary, color: token.colorTextSecondary }}>{copy.scopeLabel}</span>
        <strong>
          {copy.rowScopeHead(
            row.warehouseName || stockPageCopy.missing,
            row.ownerName || stockPageCopy.missing,
            productLabel,
          )}
        </strong>
        <span style={{ display: 'flex', flexWrap: 'wrap', gap: spacing[4] }}>
          {splitTags.length ? splitTags.map((text) => <Tag key={text}>{text}</Tag>) : copy.rowSplitNone}
        </span>
      </div>
      {!scope ? (
        <Alert type="warning" showIcon title="当前行范围缺少单件重量，暂不能读取件重明细。" />
      ) : !hasBuckets ? (
        <span data-testid="stock-row-buckets-empty" style={{ color: token.colorTextSecondary }}>
          {copy.empty}
        </span>
      ) : query.error ? (
        <RequestError error={query.error} retry={query.refetch} />
      ) : !query.data ? (
        <span
          role="status"
          data-testid="stock-row-buckets-loading"
          style={{ color: token.colorTextSecondary }}
        >
          {copy.loading}
        </span>
      ) : (
        <strong data-testid="stock-row-buckets-summary" style={{ fontVariantNumeric: 'tabular-nums' }}>
          {copy.summary(query.data.total, query.data.summary.pieces, tonnes(query.data.summary.weightGrams))}
        </strong>
      )}
      {scope && hasBuckets && (
        <div data-testid="stock-row-buckets-table" style={{ minWidth: 0 }}>
          <ProTable<StockBucketRow>
            rowKey="id"
            columns={rowColumns}
            dataSource={query.data?.items ?? []}
            loading={query.isFetching}
            search={false}
            options={false}
            tableLayout="fixed"
            scroll={{ x: ROW_TABLE_X }}
            onChange={onChange}
            locale={{ emptyText: <EmptyState description={query.data ? copy.empty : ''} /> }}
            pagination={{
              current: page,
              pageSize,
              total: query.data?.total ?? 0,
              showSizeChanger: true,
              pageSizeOptions: PAGE_SIZES,
              showTotal: (count) => `共 ${count} 个桶`,
            }}
          />
        </div>
      )}
      {adjusting && <BucketAdjustmentDrawer row={adjusting} onClose={() => setAdjusting(null)} />}
      {roughTarget && <RoughLocationDrawer target={roughTarget} onClose={() => setRoughTarget(null)} />}
    </div>
  );
}
