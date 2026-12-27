import type { ProColumns } from '@ant-design/pro-components';
import { Button, Space, theme } from 'antd';
import { roughLocationCopy, tonnes, type StockBucketRow } from '@wms/contracts';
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
export function bucketColumns(
  sort: BucketSortState,
  onAdjust?: (row: StockBucketRow) => void,
  onRoughLocation?: (row: StockBucketRow) => void,
): ProColumns<StockBucketRow>[] {
  return [
    {
      title: copy.columns.productName,
      dataIndex: 'productName',
      width: 170,
      ellipsis: { showTitle: false },
    },
    {
      title: copy.columns.productModel,
      dataIndex: 'productModel',
      width: 110,
      ellipsis: { showTitle: false },
      render: (_, row) => row.productModel ?? copy.modelMissing,
    },
    {
      title: copy.columns.batchNo,
      dataIndex: 'batchNo',
      width: 110,
      sorter: true,
      sortOrder: sortOrder('batchNo', sort),
      render: (_, row) => row.batchNo ?? copy.unbatched,
    },
    {
      title: copy.columns.grade,
      dataIndex: 'grade',
      width: 80,
      sorter: true,
      sortOrder: sortOrder('grade', sort),
      render: (_, row) => row.grade ?? copy.ungraded,
    },
    {
      title: copy.columns.pieceWeight,
      dataIndex: 'pieceWeightGrams',
      width: 110,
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
      width: 100,
      align: 'right',
      render: (_, row) => <span data-testid="stock-bucket-tonnes">{tonnes(row.weightGrams)}</span>,
    },
    {
      title: copy.columns.warehouse,
      dataIndex: 'warehouseCode',
      width: 150,
      sorter: true,
      sortOrder: sortOrder('warehouseCode', sort),
      render: (_, row) => `${row.warehouseName}（${row.warehouseCode}）`,
    },
    {
      title: copy.columns.owner,
      dataIndex: 'ownerCode',
      width: 100,
      sorter: true,
      sortOrder: sortOrder('ownerCode', sort),
      ellipsis: { showTitle: false },
      render: (_, row) => row.ownerName,
    },
    {
      title: roughLocationCopy.area,
      dataIndex: 'roughArea',
      width: 120,
      render: (_, row) => <span data-testid="stock-bucket-rough-area">{row.roughArea ?? '—'}</span>,
    },
    {
      title: roughLocationCopy.packagingTrait,
      dataIndex: 'packagingTrait',
      width: 130,
      render: (_, row) => (
        <span data-testid="stock-bucket-packaging-trait">{row.packagingTrait ?? '—'}</span>
      ),
    },
    ...(onAdjust || onRoughLocation
      ? [
          {
            title: '操作',
            key: 'action',
            width: 200,
            fixed: 'right' as const,
            hideInSetting: true,
            render: (_: unknown, row: StockBucketRow) => (
              <Space size={8}>
                {onAdjust && (
                  <Button type="link" onClick={() => onAdjust(row)}>
                    {copy.adjust}
                  </Button>
                )}
                {onRoughLocation && (
                  <Button type="link" onClick={() => onRoughLocation(row)}>
                    {roughLocationCopy.update}
                  </Button>
                )}
              </Space>
            ),
          },
        ]
      : []),
  ];
}

/** 行级件重明细需要的列：批号、等级、单件重量、件数、重量、粗位置（区域/包装特征）与权限操作。 */
const ROW_BUCKET_COLUMNS = [
  'batchNo',
  'grade',
  'pieceWeightGrams',
  'pieces',
  'weightGrams',
  'roughArea',
  'packagingTrait',
] as const;

const ROW_BUCKET_WIDTH: Record<string, number> = {
  batchNo: 112,
  grade: 86,
  pieceWeightGrams: 124,
  pieces: 88,
  weightGrams: 104,
  roughArea: 116,
  packagingTrait: 124,
};

/**
 * P25 §3.4.5：行级「件重明细」列——复用 bucketColumns 的字段/排序/文案/数据口径，只收窄为当前行需要的一组列；
 * 管理员可调整件数/更新粗位置，operator 不传操作即只读。数字保持 14px、右对齐、等宽，0 值次色不隐藏。
 */
export function rowBucketColumns(
  sort: BucketSortState,
  onAdjust?: (row: StockBucketRow) => void,
  onRoughLocation?: (row: StockBucketRow) => void,
): ProColumns<StockBucketRow>[] {
  const fields = bucketColumns(sort)
    .filter((column) => (ROW_BUCKET_COLUMNS as readonly string[]).includes(String(column.dataIndex)))
    .map((column) => {
      const key = String(column.dataIndex);
      const width = ROW_BUCKET_WIDTH[key] ?? Number(column.width) ?? 100;
      if (key === 'pieces') return { ...column, width, render: (_: unknown, row: StockBucketRow) => <BucketPiecesCell value={row.pieces} /> };
      if (key === 'weightGrams') return { ...column, width, render: (_: unknown, row: StockBucketRow) => <BucketWeightCell grams={row.weightGrams} /> };
      return { ...column, width };
    });
  if (!onAdjust && !onRoughLocation) return fields;
  return [
    ...fields,
    {
      title: '操作',
      key: 'action',
      width: Math.max(120, (onAdjust ? 86 : 0) + (onRoughLocation ? 92 : 0)),
      fixed: 'right',
      hideInSetting: true,
      render: (_: unknown, row: StockBucketRow) => (
        <Space size={0}>
          {onAdjust && (
            <Button type="link" size="small" data-testid="stock-row-bucket-adjust" onClick={() => onAdjust(row)}>
              {copy.adjust}
            </Button>
          )}
          {onRoughLocation && (
            <Button type="link" size="small" data-testid="stock-row-bucket-rough" onClick={() => onRoughLocation(row)}>
              {roughLocationCopy.update}
            </Button>
          )}
        </Space>
      ),
    },
  ];
}

function BucketPiecesCell({ value }: { value: number }) {
  const { token } = theme.useToken();
  return (
    <span
      data-testid="stock-bucket-pieces"
      style={{
        color: value === 0 ? token.colorTextSecondary : undefined,
        fontSize: token.fontSize,
        fontVariantNumeric: 'tabular-nums',
        whiteSpace: 'nowrap',
      }}
    >
      {value}
    </span>
  );
}

function BucketWeightCell({ grams }: { grams: number }) {
  const { token } = theme.useToken();
  return (
    <span
      data-testid="stock-bucket-tonnes"
      style={{
        color: grams === 0 ? token.colorTextSecondary : undefined,
        fontSize: token.fontSize,
        fontVariantNumeric: 'tabular-nums',
        whiteSpace: 'nowrap',
      }}
    >
      {tonnes(grams)}
    </span>
  );
}
