import type { ProColumns } from '@ant-design/pro-components';
import type { ReactNode } from 'react';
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
import { displayFieldValue } from './query-attributes';

const ACTION_COLUMN_WIDTH = 112;
const MERGED_ACTION_COLUMN_WIDTH = 112;
// 合并视图列名带「合计」，需留足宽度避免表头省略。
const MERGED_PACKAGES_WIDTH = 98;
const MERGED_WEIGHT_WIDTH = 106;
const SECONDARY_FIELD_KEYS = ['categoryCode', 'packageType', 'packageColor', 'strapColor', 'unit'] as const;

export type StockLayerView = 'all' | 'aggregate' | 'bucket';
export type StockView = 'rows' | 'by-product' | 'by-warehouse';
export type StockSplit = '' | 'batch' | 'grade' | 'batch-grade' | 'bucket';

export interface StockSearchHighlight {
  text: string;
  field: string;
  exact: boolean;
}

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
  /** P19：按有效显示方案（通用/货主覆盖/本页临时）展示的附加字段键。 */
  displayFields?: ReadonlySet<string>;
  /** 动态属性/字段的展示名（来自服务端显示方案目录）。 */
  displayLabels?: ReadonlyMap<string, string>;
  /** P19：综合搜索命中高亮（显示文本安全切分，不注入 HTML）。 */
  search?: StockSearchHighlight;
}

/**
 * 库存列表列（P3-3b2b-2 + P17 + P19）：
 * - `all`（全部层，默认）：包/吨、待发、可发取两层合计，列名标注「合计」；分层值在展开行显示。
 * - `aggregate`：保持改造前聚合层单层口径。
 * - P17 视图：分仓明细 / 按商品汇总 / 按仓库汇总；分行按实桶批次/等级展示。
 * - 分行行不按整款推断待发与可发：待发显示「未按批分配」、可发显示「—」，且不进入合计与客户图。
 * - P19：商品列集中展示品名 + 完整型号 + 业务编码（精确按字段权限裁剪后返回的值），支持命中高亮。
 */
export function stockListColumns(config: StockColumnsConfig): ProColumns<WebStockQueryRow>[] {
  const { layer, view, split, canAdjust, onAdjust, onViewBucket, onRoughLocation, onGap, onToggleSelected, isSelected, show, displayFields, displayLabels, search } = config;
  const merged = layer === 'all';
  const showRough = layer !== 'all';
  const splitRow = Boolean(split);
  const totalSuffix = merged ? '（合计）' : '';
  const highlightFor = (field: string) => (search && matchesSearchField(search.field, field) ? search : undefined);
  const displayKeys = [...(displayFields ?? [])].filter((key) => key !== 'externalCode');
  const adjustAllowed = (row: WebStockRow) =>
    layer !== 'all' ||
    row.layers.aggregate.onHand.packages !== 0 ||
    row.layers.aggregate.onHand.weightGrams !== 0 ||
    row.bucket.pieces === 0;
  return [
    {
      title: '仓库',
      dataIndex: 'warehouseCode',
      width: view === 'by-product' ? 86 : 62,
      sorter: true,
      render: (_, row) => {
        if (view === 'by-product') return `覆盖 ${row.warehouseCount ?? 0} 个仓库`;
        if (view === 'by-warehouse')
          return (
            <span data-testid="stock-warehouse-product-count">{`${row.warehouseName || stockPageCopy.missing} · ${row.productCount ?? 0} 款商品`}</span>
          );
        const text = row.warehouseName || stockPageCopy.missing;
        return <Highlighted text={text} search={highlightFor('warehouseName')} />;
      },
    },
    {
      title: '商品名称',
      dataIndex: 'productName',
      width: 188,
      fixed: 'left',
      sorter: true,
      hideInSetting: true,
      render: (_, row) => {
        if (view === 'by-warehouse') return stockPageCopy.missing;
        const code = row.externalCode ?? null;
        const meta = [row.productModel, code].filter(Boolean).join(' · ');
        return (
          <div data-testid="stock-product-cell" style={{ display: 'grid', gap: 2, minWidth: 0 }}>
            <span style={{ overflowWrap: 'anywhere' }}>
              <Highlighted text={row.productName} search={highlightFor('name')} />
            </span>
            {meta && (
              <span style={{ fontSize: 12, lineHeight: '16px', opacity: 0.72, overflowWrap: 'anywhere' }}>
                <Highlighted text={meta} search={highlightByText(search)} />
              </span>
            )}
          </div>
        );
      },
    },
    {
      // 规格取 master_products.model（历史 source_model 兜底）；完整型号换行可读，同列区保持左固定。
      title: '商品规格',
      dataIndex: 'productModel',
      width: 86,
      render: (_, row) =>
        row.productModel ? (
          <span style={{ overflowWrap: 'anywhere', whiteSpace: 'normal' }}>
            <Highlighted text={row.productModel} search={highlightFor('model')} />
          </span>
        ) : (
          stockPageCopy.missing
        ),
    },
    {
      title: '货主',
      dataIndex: 'ownerName',
      width: 64,
      render: (_, row) => <Highlighted text={row.ownerName} search={highlightFor('ownerName')} />,
    },
    {
      title: '业务编码',
      key: 'externalCode',
      dataIndex: 'externalCode',
      width: 104,
      // §4.2：新增列默认隐藏，列设置/显示方案可开启；商品列已集中展示业务编码。
      hideInTable: !show.has('externalCode'),
      render: (_, row) => (
        <span data-testid="stock-row-external-code">
          <Highlighted text={row.externalCode ?? '未记录'} search={highlightFor('externalCode')} />
        </span>
      ),
    },
    ...SECONDARY_FIELD_KEYS.filter((key) => displayKeys.includes(key)).map((fieldKey) => ({
      title: displayLabels?.get(fieldKey) ?? fieldKey,
      key: fieldKey,
      width: 96,
      render: (_: unknown, row: WebStockQueryRow) => {
        const value = displayFieldValue(row, fieldKey);
        return value ? (
          <span data-testid={`stock-row-${fieldKey}`}>
            <Highlighted text={value} search={highlightFor(fieldKey)} />
          </span>
        ) : (
          stockPageCopy.missing
        );
      },
    })),
    ...displayKeys.filter((key) => key.startsWith('cf:')).map((fieldKey) => ({
      title: displayLabels?.get(fieldKey) ?? stockPageCopy.customerImage.dynamicField,
      key: fieldKey,
      width: 108,
      render: (_: unknown, row: WebStockQueryRow) => {
        const value = displayFieldValue(row, fieldKey);
        return value ? (
          <span data-testid={`stock-row-${fieldKey}`}>
            <Highlighted text={value} search={highlightFor(fieldKey)} />
          </span>
        ) : (
          stockPageCopy.missing
        );
      },
    })),
    ...splitColumns(split),
    {
      title: splitRow ? '件数（实桶）' : `库存包数${totalSuffix}`,
      dataIndex: 'packages',
      width: merged || splitRow ? MERGED_PACKAGES_WIDTH : 100,
      align: 'right',
      sorter: true,
      render: (_, row) => <span data-testid="stock-row-packages">{row.packages}</span>,
    },
    {
      title: splitRow ? '重量（吨，实桶）' : `库存重量（吨${merged ? '，合计' : ''}）`,
      dataIndex: 'weightGrams',
      width: merged || splitRow ? MERGED_WEIGHT_WIDTH : 114,
      align: 'right',
      sorter: true,
      render: (_, row) => <span data-testid="stock-row-tonnes">{tonnes(row.weightGrams)}</span>,
    },
    {
      title: `${stockBalanceCopy.pending}${splitRow ? '' : totalSuffix}`,
      dataIndex: 'pending',
      width: 82,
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
      width: 88,
      align: 'right',
      render: (_, row) =>
        splitRow ? (
          <Tooltip title={stockPageCopy.split.hint}>
            <span data-testid="stock-available" tabIndex={0}>
              {stockPageCopy.missing}
            </span>
          </Tooltip>
        ) : (
          <span style={{ alignItems: 'center', display: 'inline-flex', gap: 4, justifyContent: 'flex-end', whiteSpace: 'nowrap' }}>
            <AvailableStock quantity={row.available} />
            {row.hasGap && (
              <Tag color="error" data-testid="stock-row-gap-inline" style={{ marginInlineEnd: 0 }}>
                {stockPageCopy.gap.row}
              </Tag>
            )}
          </span>
        ),
    },
    {
      title: '提示',
      key: 'gap',
      width: 92,
      hideInTable: !show.has('gap'),
      render: (_, row) => <GapCell row={row} split={split} />,
    },
    ...(showRough
      ? [
          {
            title: roughLocationCopy.area,
            dataIndex: 'roughArea',
            width: 112,
            render: (_: unknown, row: WebStockQueryRow) => (
              <span data-testid="stock-rough-area">{row.roughArea ?? '—'}</span>
            ),
          },
          {
            title: roughLocationCopy.packagingTrait,
            dataIndex: 'packagingTrait',
            width: 120,
            render: (_: unknown, row: WebStockQueryRow) => (
              <span data-testid="stock-packaging-trait">{row.packagingTrait ?? '—'}</span>
            ),
          },
        ]
      : []),
    {
      title: stockPageCopy.aging,
      dataIndex: 'agingBuckets',
      width: 96,
      hideInTable: !show.has('aging'),
      render: (_, row) =>
        splitRow ? (
          <span data-testid="stock-aging-split" style={{ color: 'inherit' }}>
            {stockPageCopy.split.onlyUnaging} {tonnes(row.unagingGrams)} {stockPageCopy.tonnes}
          </span>
        ) : (
          <StockAgingCell {...row} />
        ),
    },
    {
      title: '最近变动',
      dataIndex: 'lastMovementAt',
      width: 132,
      hideInTable: !show.has('lastMovement'),
      render: (_, row) => (row.lastMovementAt ? listTime(row.lastMovementAt) : '—'),
    },
    {
      title: '商品编码',
      dataIndex: 'productCode',
      width: 170,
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
        const showSelect = onToggleSelected !== undefined && view === 'rows';
        const showDetail = view !== 'by-warehouse' && Boolean(row.productCode);
        const selected = isSelected?.(row) ?? false;
        if (!showAdjust && !showBucket && !showRoughLocation && !showGap && !showSelect && !showDetail) return null;
        return (
          <Space size={4} wrap>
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
            {showSelect && (
              <Button type="link" size="small" onClick={() => onToggleSelected!(row)}>
                {selected ? stockPageCopy.selection.remove : stockPageCopy.selection.add}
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
          </Space>
        );
      },
    },
  ];
}

function matchesSearchField(field: string, column: string): boolean {
  if (!field || field === 'all') return true;
  return field === column;
}

function highlightByText(search: StockSearchHighlight | undefined): StockSearchHighlight | undefined {
  return search;
}

/** 安全高亮：只切分显示文本为 React 节点，不使用 dangerouslySetInnerHTML。 */
function Highlighted({ text, search }: { text: string; search?: StockSearchHighlight }) {
  if (!search || !search.text.trim()) return <>{text}</>;
  const normalized = text.normalize('NFKC').toLocaleLowerCase();
  const query = search.text.normalize('NFKC').toLocaleLowerCase().trim();
  if (!query || normalized.length !== text.length) return <>{text}</>;
  if (search.exact) {
    const groups = query.split(/[,;、\n\r|]+/).map((group) => group.trim()).filter(Boolean);
    return groups.includes(normalized) ? <span style={{ fontWeight: 600 }}>{text}</span> : <>{text}</>;
  }
  const fragments = [...new Set(query.split(/[\s\u3000,;、|]+/).filter(Boolean))];
  if (!fragments.length) return <>{text}</>;
  const ranges: [number, number][] = [];
  for (const fragment of fragments) {
    let from = 0;
    while (fragment && from <= normalized.length) {
      const index = normalized.indexOf(fragment, from);
      if (index < 0) break;
      ranges.push([index, index + fragment.length]);
      from = index + fragment.length;
    }
  }
  if (!ranges.length) return <>{text}</>;
  ranges.sort((left, right) => left[0] - right[0]);
  const merged: [number, number][] = [];
  for (const range of ranges) {
    const last = merged[merged.length - 1];
    if (last && range[0] <= last[1]) last[1] = Math.max(last[1], range[1]);
    else merged.push([...range]);
  }
  const nodes: ReactNode[] = [];
  let cursor = 0;
  for (const [start, end] of merged) {
    if (start > cursor) nodes.push(text.slice(cursor, start));
    nodes.push(<span key={`${start}-${end}`} style={{ fontWeight: 600 }}>{text.slice(start, end)}</span>);
    cursor = end;
  }
  if (cursor < text.length) nodes.push(text.slice(cursor));
  return <>{nodes}</>;
}

function splitColumns(split: StockSplit): ProColumns<WebStockQueryRow>[] {
  const batch: ProColumns<WebStockQueryRow> = {
    title: stockPageCopy.split.batch,
    dataIndex: 'batchNo',
    width: 120,
    render: (_, row) => row.batchNo ?? stockPageCopy.split.noBatch,
  };
  const grade: ProColumns<WebStockQueryRow> = {
    title: stockPageCopy.split.grade,
    dataIndex: 'grade',
    width: 96,
    render: (_, row) => row.grade ?? stockPageCopy.split.noGrade,
  };
  const pieceWeight: ProColumns<WebStockQueryRow> = {
    title: `${stockPageCopy.split.pieceWeight}（kg）`,
    dataIndex: 'pieceWeightGrams',
    width: 120,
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
