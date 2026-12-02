import type { ProColumns } from '@ant-design/pro-components';
import { tonnes, type StockBucketRow } from '@wms/contracts';
import { gramsToKilograms } from '../document-lines/measure-format';
import { bucketCopy as copy } from './bucket-copy';

export interface BucketSortState {
  field?: string;
  direction?: string;
  explicit: boolean;
}

function sortOrder(key: string, sort: BucketSortState): 'ascend' | 'descend' | null {
  if (!sort.explicit || sort.field !== key) return null;
  return sort.direction === 'desc' ? 'descend' : 'ascend';
}

const kg = (grams: number) => `${gramsToKilograms(grams).toFixed(1)} kg`;

/** 件重桶层列表列：商品/型号/批号/等级/具体件重/件数/吨；无批次/无等级按「未分批/未分级」显示，不虚构值。 */
export function bucketColumns(sort: BucketSortState): ProColumns<StockBucketRow>[] {
  return [
    {
      title: copy.columns.productName,
      dataIndex: 'productName',
      width: 190,
      ellipsis: { showTitle: false },
    },
    {
      title: copy.columns.productModel,
      dataIndex: 'productModel',
      width: 130,
      ellipsis: { showTitle: false },
      render: (_, row) => row.productModel ?? copy.modelMissing,
    },
    {
      title: copy.columns.batchNo,
      dataIndex: 'batchNo',
      width: 130,
      sorter: true,
      sortOrder: sortOrder('batchNo', sort),
      render: (_, row) => row.batchNo ?? copy.unbatched,
    },
    {
      title: copy.columns.grade,
      dataIndex: 'grade',
      width: 90,
      sorter: true,
      sortOrder: sortOrder('grade', sort),
      render: (_, row) => row.grade ?? copy.ungraded,
    },
    {
      title: copy.columns.pieceWeight,
      dataIndex: 'pieceWeightGrams',
      width: 130,
      align: 'right',
      sorter: true,
      sortOrder: sortOrder('pieceWeightGrams', sort),
      render: (_, row) => (
        <span data-testid="stock-bucket-piece-weight" style={{ whiteSpace: 'nowrap' }}>
          {kg(row.pieceWeightGrams)}
        </span>
      ),
    },
    {
      title: copy.columns.pieces,
      dataIndex: 'pieces',
      width: 80,
      align: 'right',
      sorter: true,
      sortOrder: sortOrder('pieces', sort),
      render: (_, row) => <span data-testid="stock-bucket-pieces">{row.pieces}</span>,
    },
    {
      title: copy.columns.tonnes,
      dataIndex: 'weightGrams',
      width: 110,
      align: 'right',
      render: (_, row) => <span data-testid="stock-bucket-tonnes">{tonnes(row.weightGrams)}</span>,
    },
    {
      title: copy.columns.warehouse,
      dataIndex: 'warehouseCode',
      width: 190,
      sorter: true,
      sortOrder: sortOrder('warehouseCode', sort),
      render: (_, row) => `${row.warehouseName}（${row.warehouseCode}）`,
    },
    {
      title: copy.columns.owner,
      dataIndex: 'ownerCode',
      width: 120,
      sorter: true,
      sortOrder: sortOrder('ownerCode', sort),
      ellipsis: { showTitle: false },
      render: (_, row) => row.ownerName,
    },
  ];
}
