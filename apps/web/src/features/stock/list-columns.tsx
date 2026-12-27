import type { ProColumns } from '@ant-design/pro-components';
import type { HTMLAttributes, ReactNode } from 'react';
import { listTime, stockBalanceCopy, tonnes, type WebStockQueryRow, type WebStockRow } from '@wms/contracts';
import { Button, Dropdown, Space, Tag, Tooltip, theme } from 'antd';
import type { MenuProps } from 'antd';
import { EllipsisOutlined } from '@ant-design/icons';
import { OverflowText } from '../../components/OverflowText';
import { HintTooltip } from '../../components/HintTooltip';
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
import { STOCK_RECOMMENDED_WIDTH } from './stock-column-layout';

// P25 §3.1：行内只保留「核对」文字操作，其余进入更多；操作列按推荐布局 92px。
const ACTION_COLUMN_WIDTH = STOCK_RECOMMENDED_WIDTH.action;
// 分行表头文字较长（件数/按件重登记库存），保留独立宽度；其余布局使用推荐宽度。
const SPLIT_PACKAGES_WIDTH = 128;
const SPLIT_WEIGHT_WIDTH = 140;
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
  /** P25：打开行级「件重明细」；trigger 用于关闭抽屉后回焦到触发按钮。 */
  onViewBucket?: (row: WebStockQueryRow, trigger?: HTMLElement | null) => void;
  onRoughLocation?: (row: WebStockQueryRow) => void;
  /** 分仓核对：按当前行打开分仓抽屉（汇总行先回到明细分仓）。 */
  /** P25：打开行级「分仓核对」；trigger 用于关闭抽屉后回焦到触发按钮。 */
  onGap?: (row: WebStockQueryRow, trigger?: HTMLElement | null) => void;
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
 * - `all`（全部库存，默认）：包/吨、待发、可发取两类计量方式合计，列名标注「合计」；分类值在展开行显示。
 * - `aggregate`：保持改造前按包数和吨数登记的库存。
 * - P17 视图：分仓明细 / 按商品汇总 / 按仓库汇总；按件重分行时按已入账的批号、等级展示。
 * - 分行行不按整款推断待发与可发：待发显示「未按批分配」、可发显示「—」，且不进入合计与客户图。
 * - P19：商品列集中展示品名 + 完整型号 + 业务编码（精确按字段权限裁剪后返回的值），支持命中高亮。
 */
export function stockListColumns(config: StockColumnsConfig): ProColumns<WebStockQueryRow>[] {
  const { layer, view, split, canAdjust, onAdjust, onViewBucket, onRoughLocation, onGap, onToggleSelected, isSelected, show, displayFields, displayLabels, search } = config;
  const merged = layer === 'all';
  // P25 §3.1：全部层默认不显示粗位置列，但保留在列设置/显示方案中按需开启；聚合层保持既有默认显示。
  const showRough = layer !== 'all' || show.has('rough');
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
      // P2-01：品名 / 完整型号 / 业务编码集中同列分行；用 dataIndex 数组避开默认的整格单行溢出，
      // 由 OverflowText 按行提供「实际截断才展示全文」的 Tooltip 兜底（hover-tooltip 断言同口径）。
      title: '商品名称',
      key: 'productName',
      dataIndex: ['productName'] as unknown as string,
      width: STOCK_RECOMMENDED_WIDTH.productName,
      fixed: 'left',
      sorter: true,
      hideInSetting: true,
      ellipsis: false,
      onCell: () => ({ 'data-export-field': 'productName' }) as HTMLAttributes<HTMLElement>,
      render: (_, row) => {
        if (view === 'by-warehouse') return stockPageCopy.missing;
        const code = row.externalCode ?? null;
        const meta = [row.productModel, code].filter(Boolean).join(' · ');
        return (
          <div data-testid="stock-product-cell" style={{ display: 'grid', minWidth: 0 }}>
            <div style={{ fontSize: 14, lineHeight: '18px', minWidth: 0 }}>
              <OverflowText text={row.productName}>
                <Highlighted text={row.productName} search={highlightFor('name')} />
              </OverflowText>
            </div>
            {meta && (
              <div data-testid="stock-product-model" style={{ fontSize: 12, lineHeight: '16px', minWidth: 0, opacity: 0.72 }}>
                <OverflowText text={meta} tabIndex={-1}>
                  <Highlighted text={meta} search={highlightByText(search)} />
                </OverflowText>
              </div>
            )}
          </div>
        );
      },
    },
    {
      title: '仓库',
      dataIndex: 'warehouseCode',
      width: STOCK_RECOMMENDED_WIDTH.warehouseCode,
      sorter: true,
      ellipsis: false,
      render: (_, row) => {
        if (view === 'by-product') return `覆盖 ${row.warehouseCount ?? 0} 个仓库`;
        if (view === 'by-warehouse')
          return (
          <span data-testid="stock-warehouse-product-count" style={{ overflowWrap: 'anywhere', whiteSpace: 'normal' }}>
              {`${row.warehouseName || stockPageCopy.missing} · ${row.productCount ?? 0} 款商品`}
            </span>
          );
        const text = row.warehouseName || stockPageCopy.missing;
        return (
          <span
            data-testid="stock-warehouse-name"
            style={{ display: 'block', lineHeight: '18px', overflowWrap: 'anywhere', whiteSpace: 'normal' }}
          >
            <Highlighted text={text} search={highlightFor('warehouseName')} />
          </span>
        );
      },
    },
    {
      title: '货主',
      dataIndex: 'ownerName',
      width: STOCK_RECOMMENDED_WIDTH.ownerName,
      // 允许换行完整展示（不再默认单行省略）；旧测试要求 1440/1280 可见「货主」列。
      ellipsis: false,
    },
    {
      // 保留既有列 key（保存视图/列设置兼容）：默认隐藏，型号已并入商品列分行；旧视图显式开启仍可恢复。
      title: '商品规格',
      dataIndex: 'productModel',
      width: 96,
      hideInTable: true,
      render: (_, row) => row.productModel ?? stockPageCopy.missing,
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
      title: splitRow ? '件数（按件重登记库存）' : `库存包数${totalSuffix}`,
      dataIndex: 'packages',
      width: splitRow ? SPLIT_PACKAGES_WIDTH : STOCK_RECOMMENDED_WIDTH.packages,
      align: 'right',
      // F-DR-01：表头完整可辨（允许换行，不省略成「库存…」）。
      ellipsis: false,
      sorter: true,
      render: (_, row) => <StockPackagesCell value={row.packages} />,
    },
    {
      // F-DR-01：合并合计列用「重量（吨，合计）」两行可完整显示，不省略成「库存…」。
      title: splitRow ? '重量（吨，按件重登记库存）' : `重量（吨${merged ? '，合计' : ''}）`,
      dataIndex: 'weightGrams',
      width: splitRow ? SPLIT_WEIGHT_WIDTH : STOCK_RECOMMENDED_WIDTH.weightGrams,
      align: 'right',
      ellipsis: false,
      sorter: true,
      render: (_, row) => <StockWeightCell grams={row.weightGrams} />,
    },
    {
      title: `${stockBalanceCopy.pending}${splitRow ? '' : totalSuffix}`,
      dataIndex: 'pending',
      width: STOCK_RECOMMENDED_WIDTH.pending,
      align: 'right',
      ellipsis: false,
      render: (_, row) =>
        splitRow ? (
          <HintTooltip title={stockPageCopy.split.hint}>
            <span data-testid="stock-pending" style={{ whiteSpace: 'nowrap', color: 'inherit' }} tabIndex={0}>
              {stockPageCopy.split.pendingUnallocated}
            </span>
          </HintTooltip>
        ) : row.pendingUnknown === true || row.pendingAllocation === 'unallocated' ? (
          <HintTooltip title={stockPageCopy.unknownPendingHint}>
            <span data-testid="stock-pending" style={{ whiteSpace: 'nowrap' }} tabIndex={0}>
              {stockPageCopy.unknown}
            </span>
          </HintTooltip>
        ) : (
          <StockPendingCell packages={row.pending.packages} weightGrams={row.pending.weightGrams} />
        ),
    },
    {
      title: `${stockBalanceCopy.available}${splitRow ? '' : totalSuffix}`,
      dataIndex: 'available',
      width: STOCK_RECOMMENDED_WIDTH.available,
      align: 'right',
      ellipsis: false,
      render: (_, row) =>
        splitRow ? (
          <HintTooltip title={stockPageCopy.split.hint}>
            <span data-testid="stock-available" tabIndex={0}>
              {stockPageCopy.missing}
            </span>
          </HintTooltip>
        ) : row.availableUnknown === true ||
          row.pendingUnknown === true ||
          row.pendingAllocation === 'unallocated' ? (
          <HintTooltip title={stockPageCopy.unknownAvailableHint}>
            <span data-testid="stock-available" tabIndex={0}>
              {stockPageCopy.unknown}
            </span>
          </HintTooltip>
        ) : (
          <span style={{ alignItems: 'center', display: 'inline-flex', flexWrap: 'wrap', gap: 4, justifyContent: 'flex-end', whiteSpace: 'nowrap' }}>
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
      width: 88,
      hideInTable: !show.has('gap'),
      render: (_, row) => <GapCell row={row} split={split} />,
    },
    {
      title: roughLocationCopy.area,
      dataIndex: 'roughArea',
      width: 112,
      hideInTable: !showRough,
      render: (_: unknown, row: WebStockQueryRow) => (
        <span data-testid="stock-rough-area">{row.roughArea ?? '—'}</span>
      ),
    },
    {
      title: roughLocationCopy.packagingTrait,
      dataIndex: 'packagingTrait',
      width: 120,
      hideInTable: !showRough,
      render: (_: unknown, row: WebStockQueryRow) => (
        <span data-testid="stock-packaging-trait">{row.packagingTrait ?? '—'}</span>
      ),
    },
    {
      title: stockPageCopy.aging,
      dataIndex: 'agingBuckets',
      // F23/R2-T8-F01：库龄列需完整显示「不可归龄」状态与吨数，不靠省略号/Tooltip 兜底；较长的吨数在列内换行。
      width: STOCK_RECOMMENDED_WIDTH.agingBuckets,
      hideInTable: !show.has('aging'),
      ellipsis: false,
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
      render: (_, row) =>
        isInternalProductCode(row.productCode) ? (
          '—'
        ) : (
          <Highlighted text={row.productCode} search={highlightFor('productCode')} />
        ),
    },
    {
      title: '操作',
      key: 'action',
      valueType: 'option',
      width: ACTION_COLUMN_WIDTH,
      fixed: 'right',
      hideInSetting: true,
      render: (_, row) => {
        const showAdjust = canAdjust && view === 'rows' && adjustAllowed(row);
        const showBucket =
          view === 'rows' &&
          merged &&
          row.bucket.pieces > 0 &&
          (split !== 'bucket' || typeof row.pieceWeightGrams === 'number') &&
          onViewBucket !== undefined;
        // P25-11（T6 R-02）：split 行不提供按聚合层目标执行的「更新粗位置」入口（含全部层开启粗位置列时）；
        // 桶级粗位置维护仍在全量桶层视图与行级件重明细抽屉内按权限保留。
        const showRoughLocation = view === 'rows' && showRough && !splitRow && onRoughLocation !== undefined;
        const showGap = onGap !== undefined && view !== 'by-warehouse';
        const showSelect = onToggleSelected !== undefined && view === 'rows';
        const showDetail = view !== 'by-warehouse' && Boolean(row.productCode);
        const selected = isSelected?.(row) ?? false;
        if (!showAdjust && !showBucket && !showRoughLocation && !showGap && !showSelect && !showDetail) return null;
        // 更多菜单项点击后回焦到「更多」触发按钮（行抽屉关闭时由工作区归还焦点）。
        let moreTrigger: HTMLElement | null = null;
        const moreItems: MenuProps['items'] = [];
        if (showBucket)
          moreItems.push({
            key: 'bucket',
            label: bucketCopy.viewBucket,
            onClick: () => onViewBucket!(row, moreTrigger),
          });
        if (showAdjust)
          moreItems.push({
            key: 'adjust',
            label: '调整库存',
            onClick: () => onAdjust(row),
          });
        if (showRoughLocation)
          moreItems.push({
            key: 'rough-location',
            label: roughLocationCopy.update,
            onClick: () => onRoughLocation!(row),
          });
        if (showDetail)
          moreItems.push({
            key: 'detail',
            label: (
              <ListDetailLink to={productDetailHref(row.productCode, row.warehouseCode, row.ownerCode)}>
                详情
              </ListDetailLink>
            ),
          });
        if (showSelect)
          moreItems.push({
            key: 'select',
            label: (
              <span data-testid="stock-row-select-action">
                {selected ? stockPageCopy.selection.remove : stockPageCopy.selection.add}
              </span>
            ),
            onClick: () => onToggleSelected!(row),
          });
        return (
          <Space size={0} wrap={false} className="stock-row-actions">
            {showGap && (
              <Button
                type="link"
                size="small"
                className="stock-row-action"
                onClick={(event) => onGap!(row, event.currentTarget)}
              >
                {stockPageCopy.gap.check}
              </Button>
            )}
            {moreItems.length > 0 && (
              <Dropdown menu={{ items: moreItems }} trigger={['click']} placement="bottomRight">
                {/* Dropdown 需要单一触发子元素；Tooltip 只挂在按钮上，文案与可访问名一致。 */}
                <span style={{ display: 'inline-flex' }}>
                  <Tooltip title={stockPageCopy.actionMore} trigger={['hover', 'focus']}>
                    <Button
                      ref={(node) => {
                        moreTrigger = node;
                      }}
                      type="text"
                      size="small"
                      className="stock-row-more"
                      icon={<EllipsisOutlined />}
                      aria-label={stockPageCopy.actionMore}
                      data-testid="stock-row-more"
                    />
                  </Tooltip>
                </span>
              </Dropdown>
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

/** P25 §3.1.7：数值保持 14px、等宽数字；有效 0 用次色弱化但不隐藏、不替换为 — 或空串。 */
function numericTone(token: ReturnType<typeof theme.useToken>['token'], value: number): string | undefined {
  return value === 0 ? token.colorTextSecondary : undefined;
}

function StockPackagesCell({ value }: { value: number }) {
  const { token } = theme.useToken();
  return (
    <span
      data-testid="stock-row-packages"
      style={{
        color: numericTone(token, value),
        fontSize: token.fontSize,
        fontVariantNumeric: 'tabular-nums',
        whiteSpace: 'nowrap',
      }}
    >
      {value}
    </span>
  );
}

function StockWeightCell({ grams }: { grams: number }) {
  const { token } = theme.useToken();
  return (
    <span
      data-testid="stock-row-tonnes"
      style={{
        color: numericTone(token, grams),
        fontSize: token.fontSize,
        fontVariantNumeric: 'tabular-nums',
        whiteSpace: 'nowrap',
      }}
    >
      {tonnes(grams)}
    </span>
  );
}

function StockPendingCell({ packages, weightGrams }: { packages: number; weightGrams: number }) {
  const { token } = theme.useToken();
  return (
    <span
      data-testid="stock-pending"
      style={{
        display: 'inline-block',
        lineHeight: '16px',
        whiteSpace: 'nowrap',
        fontSize: token.fontSize,
        fontVariantNumeric: 'tabular-nums',
      }}
    >
      <span style={{ color: numericTone(token, packages) }}>
        {packages} {stockBalanceCopy.packages}
      </span>
      <br />
      <span style={{ color: numericTone(token, weightGrams) }}>
        {tonnes(weightGrams)} {stockBalanceCopy.tonnes}
      </span>
    </span>
  );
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
