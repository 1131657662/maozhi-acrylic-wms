import type { ProColumns } from '@ant-design/pro-components';
import { listTime, stockBalanceCopy, tonnes, type WebStockQueryRow, type WebStockRow } from '@wms/contracts';
import { Button, Space, Tag, Tooltip, theme } from 'antd';
import { ListDetailLink } from '../../components/BusinessList/navigation';
import { AvailableStock } from './available-stock';
import { StockAgingCell } from './aging-cell';
import { bucketCopy } from './bucket-copy';
import { stockPageCopy } from './stock-copy';
import { isInternalProductCode } from '../../lib/product-label';
import { roughLocationCopy } from '@wms/contracts';
import { productDetailHref } from './detail-params';
import { gramsToKilograms } from '../document-lines/measure-format';

const BALANCE_COLUMN_WIDTH = 180;
const ACTION_COLUMN_WIDTH = 220;
const MERGED_ACTION_COLUMN_WIDTH = 260;
// 合并视图列名带「合计」，需留足宽度避免表头省略。
const MERGED_PACKAGES_WIDTH = 150;
const MERGED_WEIGHT_WIDTH = 190;

export type StockLayerView = 'all' | 'aggregate' | 'bucket';
export type StockView = 'rows' | 'by-product' | 'by-warehouse';
export type StockSplit = '' | 'batch' | 'grade' | 'batch-grade' | 'bucket';

export interface StockColumnsConfig {
  layer: StockLayerView;
  view: StockView;
  split: StockSplit;
  canAdjust: boolean;
  onAdjust: (row: WebStockQueryRow) => void;
  onViewBucket?: (row: WebStockQueryRow) => void;
  onRoughLocation?: (row: WebStockQueryRow) => void;
  /** 分仓核对：按当前行打开分仓抽屉（汇总行先回到明细分仓）。 */
  onGap?: (row: WebStockQueryRow) => void;
  onToggleSelected?: (row: WebStockQueryRow) => void;
  isSelected?: (row: WebStockQueryRow) => boolean;
  show: ReadonlySet<string>;
}

/**
 * 库存列表列（P3-3b2b-2 + P17）：
 * - `all`（全部层，默认）：包/吨、待发、可发取两层合计，列名标注「合计」；分层值在展开行显示。
 * - `aggregate`：保持改造前聚合层单层口径。
 * - P17 视图：分仓明细 / 按商品汇总 / 按仓库汇总；分行按实桶批次/等级展示。
 * - 分行行不按整款推断待发与可发：待发显示「未按批分配」、可发显示「—」，且不进入合计与客户图。
 */
export function stockListColumns(config: StockColumnsConfig): ProColumns<WebStockQueryRow>[] {
  const { layer, view, split, canAdjust, onAdjust, onViewBucket, onRoughLocation, onGap, onToggleSelected, isSelected, show } = config;
  const merged = layer === 'all';
  const showRough = layer !== 'all';
  const splitRow = Boolean(split);
  const totalSuffix = merged ? '（合计）' : '';
  const adjustAllowed = (row: WebStockRow) =>
    layer !== 'all' ||
    row.layers.aggregate.onHand.packages !== 0 ||
    row.layers.aggregate.onHand.weightGrams !== 0 ||
    row.bucket.pieces === 0;
  const gapColumn: ProColumns<WebStockQueryRow>[] = show.has('gap')
    ? [
        {
          title: '提示',
          key: 'gap',
          width: 170,
          render: (_, row) => <GapCell row={row} split={split} />,
        },
      ]
    : [];
  return [
    {
      title: '仓库',
      dataIndex: 'warehouseCode',
      width: view === 'by-product' ? 130 : 120,
      sorter: true,
      render: (_, row) => {
        if (view === 'by-product') return `覆盖 ${row.warehouseCount ?? 0} 个仓库`;
        if (view === 'by-warehouse')
          return (
            <span data-testid="stock-warehouse-product-count">{`${row.warehouseName || stockPageCopy.missing} · ${row.productCount ?? 0} 款商品`}</span>
          );
        return row.warehouseName || stockPageCopy.missing;
      },
    },
    {
      title: '商品名称',
      dataIndex: 'productName',
      width: 240,
      ellipsis: { showTitle: false },
      fixed: 'left',
      sorter: true,
      hideInSetting: true,
      render: (_, row) => (view === 'by-warehouse' ? stockPageCopy.missing : row.productName),
    },
    {
      // 规格取 master_products.model（历史 source_model 兜底）；与商品名同列区，保持左固定。
      title: '商品规格',
      dataIndex: 'productModel',
      width: 150,
      ellipsis: { showTitle: false },
      render: (_, row) => row.productModel ?? stockPageCopy.missing,
    },
    {
      title: '货主',
      dataIndex: 'ownerName',
      width: 140,
      ellipsis: { showTitle: false },
    },
    ...(show.has('externalCode') && view !== 'by-warehouse'
      ? [
          {
            title: '业务编码',
            key: 'externalCode',
            dataIndex: 'externalCode',
            width: 120,
            render: (_: unknown, row: WebStockQueryRow) => (
              <span data-testid="stock-row-external-code">{row.externalCode ?? '未记录'}</span>
            ),
          },
        ]
      : []),
    ...splitColumns(split),
    {
      title: splitRow ? '件数（实桶）' : `库存包数${totalSuffix}`,
      dataIndex: 'packages',
      width: merged || splitRow ? MERGED_PACKAGES_WIDTH : 120,
      align: 'right',
      sorter: true,
      render: (_, row) => <span data-testid="stock-row-packages">{row.packages}</span>,
    },
    {
      title: splitRow ? '重量（吨，实桶）' : `库存重量（吨${merged ? '，合计' : ''}）`,
      dataIndex: 'weightGrams',
      width: merged || splitRow ? MERGED_WEIGHT_WIDTH : 160,
      align: 'right',
      sorter: true,
      render: (_, row) => <span data-testid="stock-row-tonnes">{tonnes(row.weightGrams)}</span>,
    },
    {
      title: `${stockBalanceCopy.pending}${splitRow ? '' : totalSuffix}`,
      dataIndex: 'pending',
      width: BALANCE_COLUMN_WIDTH,
      align: 'right',
      render: (_, row) =>
        splitRow ? (
          <Tooltip title={stockPageCopy.split.hint}>
            <span data-testid="stock-pending" style={{ whiteSpace: 'nowrap', color: 'inherit' }} tabIndex={0}>
              {stockPageCopy.split.pendingUnallocated}
            </span>
          </Tooltip>
        ) : (
          <span data-testid="stock-pending" style={{ whiteSpace: 'nowrap' }}>
            {row.pending.packages} {stockBalanceCopy.packages}
            <br />
            {tonnes(row.pending.weightGrams)} {stockBalanceCopy.tonnes}
          </span>
        ),
    },
    {
      title: `${stockBalanceCopy.available}${splitRow ? '' : totalSuffix}`,
      dataIndex: 'available',
      width: BALANCE_COLUMN_WIDTH,
      align: 'right',
      render: (_, row) =>
        splitRow ? (
          <Tooltip title={stockPageCopy.split.hint}>
            <span data-testid="stock-available" tabIndex={0}>
              {stockPageCopy.missing}
            </span>
          </Tooltip>
        ) : (
          <AvailableStock quantity={row.available} />
        ),
    },
    ...gapColumn,
    ...(showRough
      ? [
          {
            title: roughLocationCopy.area,
            dataIndex: 'roughArea',
            width: 120,
            render: (_: unknown, row: WebStockQueryRow) => (
              <span data-testid="stock-rough-area">{row.roughArea ?? '—'}</span>
            ),
          },
          {
            title: roughLocationCopy.packagingTrait,
            dataIndex: 'packagingTrait',
            width: 130,
            render: (_: unknown, row: WebStockQueryRow) => (
              <span data-testid="stock-packaging-trait">{row.packagingTrait ?? '—'}</span>
            ),
          },
        ]
      : []),
    ...(show.has('aging')
      ? [
          {
            title: stockPageCopy.aging,
            dataIndex: 'agingBuckets',
            width: 240,
            render: (_: unknown, row: WebStockQueryRow) =>
              splitRow ? (
                <span data-testid="stock-aging-split" style={{ color: 'inherit' }}>
                  {stockPageCopy.split.onlyUnaging} {tonnes(row.unagingGrams)} {stockPageCopy.tonnes}
                </span>
              ) : (
                <StockAgingCell {...row} />
              ),
          },
        ]
      : []),
    ...(show.has('lastMovement')
      ? [
          {
            title: '最近变动',
            dataIndex: 'lastMovementAt',
            width: 150,
            render: (_: unknown, row: WebStockQueryRow) => (row.lastMovementAt ? listTime(row.lastMovementAt) : '—'),
          },
        ]
      : []),
    {
      title: '商品编码',
      dataIndex: 'productCode',
      width: 180,
      sorter: true,
      // 历史人工编码默认隐藏，列设置开启后才显示；导出仍保留编码列。
      hideInTable: true,
      render: (_, row) => (isInternalProductCode(row.productCode) ? '—' : row.productCode),
    },
    {
      title: '操作',
      key: 'action',
      valueType: 'option',
      width: merged ? MERGED_ACTION_COLUMN_WIDTH : ACTION_COLUMN_WIDTH,
      fixed: 'right',
      hideInSetting: true,
      render: (_, row) => {
        const showAdjust = canAdjust && view === 'rows' && adjustAllowed(row);
        const showBucket = view === 'rows' && merged && row.bucket.pieces > 0 && onViewBucket !== undefined;
        const showRoughLocation = view === 'rows' && showRough && onRoughLocation !== undefined;
        const showGap = onGap !== undefined && view !== 'by-warehouse';
        const showSelect = onToggleSelected !== undefined && !splitRow && view !== 'by-warehouse';
        const showDetail = view !== 'by-warehouse' && Boolean(row.productCode);
        const selected = isSelected?.(row) ?? false;
        if (!showAdjust && !showBucket && !showRoughLocation && !showGap && !showSelect && !showDetail) return null;
        return (
          <Space size={8} wrap>
            {showDetail && (
              <ListDetailLink to={productDetailHref(row.productCode, row.warehouseCode, row.ownerCode)}>
                详情
              </ListDetailLink>
            )}
            {showGap && (
              <Button type="link" size="small" onClick={() => onGap!(row)}>
                {stockPageCopy.gap.check}
              </Button>
            )}
            {showAdjust && (
              <Button type="link" size="small" onClick={() => onAdjust(row)}>
                调整库存
              </Button>
            )}
            {showBucket && (
              <Button type="link" size="small" onClick={() => onViewBucket!(row)}>
                {bucketCopy.viewBucket}
              </Button>
            )}
            {showRoughLocation && (
              <Button type="link" size="small" onClick={() => onRoughLocation!(row)}>
                {roughLocationCopy.update}
              </Button>
            )}
            {showSelect && (
              <Button type="link" size="small" onClick={() => onToggleSelected!(row)}>
                {selected ? stockPageCopy.selection.remove : stockPageCopy.selection.add}
              </Button>
            )}
          </Space>
        );
      },
    },
  ];
}

function splitColumns(split: StockSplit): ProColumns<WebStockQueryRow>[] {
  const batch: ProColumns<WebStockQueryRow> = {
    title: stockPageCopy.split.batch,
    dataIndex: 'batchNo',
    width: 140,
    render: (_, row) => row.batchNo ?? stockPageCopy.split.noBatch,
  };
  const grade: ProColumns<WebStockQueryRow> = {
    title: stockPageCopy.split.grade,
    dataIndex: 'grade',
    width: 110,
    render: (_, row) => row.grade ?? stockPageCopy.split.noGrade,
  };
  const pieceWeight: ProColumns<WebStockQueryRow> = {
    title: `${stockPageCopy.split.pieceWeight}（kg）`,
    dataIndex: 'pieceWeightGrams',
    width: 140,
    align: 'right',
    render: (_, row) => (row.pieceWeightGrams ? gramsToKilograms(row.pieceWeightGrams).toFixed(1) : stockPageCopy.missing),
  };
  if (split === 'batch') return [batch];
  if (split === 'grade') return [grade];
  if (split === 'batch-grade') return [batch, grade];
  if (split === 'bucket') return [batch, grade, pieceWeight];
  return [];
}

function GapCell({ row, split }: { row: WebStockQueryRow; split: StockSplit }) {
  const { token } = theme.useToken();
  if (split) return <span style={{ color: token.colorTextSecondary }}>{stockPageCopy.missing}</span>;
  const count = row.gapWarehouseCount ?? row.gapProductCount ?? 0;
  const label =
    row.gapWarehouseCount !== undefined && count > 0
      ? stockPageCopy.gap.product(count)
      : row.gapProductCount !== undefined && count > 0
        ? stockPageCopy.gap.warehouse(count)
        : row.hasGap
          ? stockPageCopy.gap.row
          : '';
  if (!label) return <span style={{ color: token.colorTextSecondary }}>{stockPageCopy.missing}</span>;
  const detail = row.gap ? stockPageCopy.gap.detail(row.gap.packages, tonnes(row.gap.weightGrams)) : '';
  return (
    <Tooltip title={`${detail}${detail ? '；' : ''}${stockPageCopy.gap.guide}`} trigger={['hover', 'focus']}>
      <Tag color="error" tabIndex={0} data-testid="stock-row-gap">
        {label}
      </Tag>
    </Tooltip>
  );
}
