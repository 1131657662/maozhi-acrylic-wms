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

/** 件重桶明细只含实桶；无实桶不显示空表头，仅给一句说明。 */
export function ProductBuckets({
  data,
  admin,
  filtered,
}: {
  data: StockProductDetail;
  admin: boolean;
  filtered: boolean;
}) {
  const [target, setTarget] = useState<StockBucketRow | null>(null);
  const [loadingKey, setLoadingKey] = useState('');
  const [error, setError] = useState('');
  if (data.bucketTotal === 0) {
    return <p data-testid="product-buckets-empty">{stockDetailCopy.bucketEmpty}</p>;
  }
  if (data.buckets.length === 0) {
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
      {data.bucketTruncated && (
        <span data-testid="product-buckets-truncated">
          {/* P17：bucketTotal 现在可为 null（计数失败）；T5/T8 负责改为「总数暂不可用」。 */}
          {stockDetailCopy.bucketTruncated(STOCK_DETAIL_BUCKET_LIMIT, data.bucketTotal ?? 0)}
        </span>
      )}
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
