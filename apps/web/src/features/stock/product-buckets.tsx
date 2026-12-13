import { useState } from 'react';
import { Alert, Button, Dropdown, Space, Table, Tag } from 'antd';
import {
  STOCK_DETAIL_BUCKET_LIMIT,
  stockBucketListSchema,
  tonnes,
  type StockBucketRow,
  type StockProductDetail,
} from '@wms/contracts';
import { request } from '../../api/client';
import { gramsToKilograms } from '../document-lines/measure-format';
import { BucketAdjustmentDrawer } from './bucket-adjustment-drawer';
import { stockDetailCopy } from './stock-detail-copy';

type Row = StockProductDetail['buckets'][number];

/**
 * 件重桶明细只含实桶；P17 计数失败时 `bucketTotal=null`：
 * 显示「总数暂不可用 + 重试」，保留已读取的实桶行，不用行数冒充总数、不静默截断。
 */
export function ProductBuckets({
  data,
  admin,
  filtered,
  onRetry,
}: {
  data: StockProductDetail;
  admin: boolean;
  filtered: boolean;
  onRetry: () => void;
}) {
  const [target, setTarget] = useState<StockBucketRow | null>(null);
  const [loadingKey, setLoadingKey] = useState('');
  const [error, setError] = useState('');
  const countUnknown = data.bucketCountStatus === 'unavailable';
  if (!countUnknown && data.bucketTotal === 0) {
    return <p data-testid="product-buckets-empty">{stockDetailCopy.bucketEmpty}</p>;
  }
  if (!countUnknown && data.buckets.length === 0) {
    return (
      <p data-testid="product-buckets-empty">
        {filtered ? stockDetailCopy.bucketFilteredEmpty : stockDetailCopy.bucketEmpty}
      </p>
    );
  }
  async function openAdjust(row: Row) {
    const key = rowKey(row);
    setLoadingKey(key);
    setError('');
    const search = new URLSearchParams({
      page: '1',
      pageSize: '200',
      owner: row.ownerCode,
      warehouse: row.warehouseCode,
      productCode: data.product.code,
      pieceWeightGrams: String(row.pieceWeightGrams),
      sortBy: 'warehouseCode',
      direction: 'asc',
    });
    if (row.batchNo) search.set('batchNo', row.batchNo);
    if (row.grade) search.set('grade', row.grade);
    try {
      const result = await request(`/stock/buckets?${search}`, stockBucketListSchema);
      const found = result.items.find(
        (item) =>
          item.warehouseCode === row.warehouseCode &&
          item.ownerCode === row.ownerCode &&
          item.productCode === data.product.code &&
          item.batchNo === row.batchNo &&
          item.grade === row.grade &&
          item.pieceWeightGrams === row.pieceWeightGrams,
      );
      if (found) setTarget(found);
      else setError(stockDetailCopy.bucketMissing);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : stockDetailCopy.bucketMissing);
    } finally {
      setLoadingKey('');
    }
  }
  return (
    <div data-testid="product-buckets" style={{ display: 'grid', gap: 8, minWidth: 0 }}>
      {countUnknown && (
        <Alert
          type="warning"
          showIcon
          data-testid="product-buckets-count-unavailable"
          title={stockDetailCopy.bucketCountUnknown}
          action={
            <Button size="small" onClick={onRetry} data-testid="product-buckets-retry">
              {stockDetailCopy.retryCount}
            </Button>
          }
        />
      )}
      {error && (
        <Alert
          type="warning"
          showIcon
          title={error}
          closable
          onClose={() => setError('')}
          data-testid="product-buckets-error"
        />
      )}
      {!countUnknown && data.bucketTruncated && data.bucketTotal !== null && (
        <span data-testid="product-buckets-truncated">
          {stockDetailCopy.bucketTruncated(STOCK_DETAIL_BUCKET_LIMIT, data.bucketTotal)}
        </span>
      )}
      {data.buckets.length === 0 ? (
        countUnknown ? null : (
        <p data-testid="product-buckets-empty">{filtered ? stockDetailCopy.bucketFilteredEmpty : stockDetailCopy.bucketEmpty}</p>
        )
      ) : (
        <Table<Row>
          rowKey={rowKey}
          dataSource={data.buckets}
          size="small"
          pagination={false}
          scroll={{ x: 840 }}
          columns={[
            {
              title: stockDetailCopy.bucketColumns.batchNo,
              dataIndex: 'batchNo',
              width: 130,
              sorter: (left, right) => String(left.batchNo ?? '').localeCompare(String(right.batchNo ?? '')),
              render: (_, row) => row.batchNo ?? stockDetailCopy.missing,
            },
            {
              title: stockDetailCopy.bucketColumns.grade,
              dataIndex: 'grade',
              width: 100,
              render: (_, row) => row.grade ?? stockDetailCopy.missing,
            },
            {
              title: stockDetailCopy.bucketColumns.pieceWeight,
              dataIndex: 'pieceWeightGrams',
              width: 130,
              align: 'right',
              sorter: (left, right) => left.pieceWeightGrams - right.pieceWeightGrams,
              render: (_, row) => `${gramsToKilograms(row.pieceWeightGrams).toFixed(1)} kg`,
            },
            {
              title: stockDetailCopy.bucketColumns.pieces,
              dataIndex: 'pieces',
              width: 100,
              align: 'right',
              render: (_, row) => `${row.pieces} ${stockDetailCopy.piecesUnit}`,
            },
            {
              title: stockDetailCopy.bucketColumns.weight,
              dataIndex: 'weightGrams',
              width: 120,
              align: 'right',
              render: (_, row) => `${tonnes(row.weightGrams)} ${stockDetailCopy.tonnesUnit}`,
            },
            {
              title: stockDetailCopy.table.warehouse,
              dataIndex: 'warehouseName',
              width: 150,
              ellipsis: true,
            },
            ...(admin
              ? [
                  {
                    title: stockDetailCopy.table.action,
                    key: 'action',
                    width: 110,
                    render: (_: unknown, row: Row) => (
                      <Dropdown
                        menu={{
                          items: [{ key: 'adjust', label: stockDetailCopy.adjustBucket }],
                          onClick: () => void openAdjust(row),
                        }}
                      >
                        <Button
                          type="link"
                          size="small"
                          loading={loadingKey === rowKey(row)}
                          data-testid="product-bucket-more"
                        >
                          {stockDetailCopy.table.more}
                        </Button>
                      </Dropdown>
                    ),
                  },
                ]
              : []),
          ]}
        />
      )}
      <Space size={4} wrap>
        <Tag>{stockDetailCopy.bucketLimitHint}</Tag>
      </Space>
      {target && <BucketAdjustmentDrawer row={target} onClose={() => setTarget(null)} />}
    </div>
  );
}

function rowKey(row: Row): string {
  return [row.warehouseCode, row.ownerCode, row.batchNo ?? '', row.grade ?? '', row.pieceWeightGrams].join(':');
}
