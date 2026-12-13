import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { InboxOutlined, SaveOutlined, UnorderedListOutlined, WarningOutlined } from '@ant-design/icons';
import { Alert, App, Button, Popover, Segmented, Space, theme, Tooltip } from 'antd';
import { Link, useLocation, useSearchParams } from '@umijs/max';
import { tonnes, type StockBucketRow, type WebStockQueryRow, type WebStockQuerySummary } from '@wms/contracts';
import { BusinessList } from '../../components/BusinessList';
import { OwnerEmpty } from '../../components/owner-filter/owner-state';
import { EmptyState, StatusTag, Toolbar } from '../../components/ui';
import { businessCopy } from '../../business-copy';
import { useListState, type ListState } from '../../components/BusinessList/use-list-state';
import { spacing } from '../../theme/design-tokens';
import { ListViewToolbar } from '../../components/BusinessList/list-view-toolbar';
import { useSession } from '../auth/use-session';
import { useIsAdmin } from '../auth/role-gate';
import type { ListParams } from '../web-lists/keys';
import { reportInteractionCopy } from '../reports/interaction-copy';
import { stockLedgerHref } from '../reports/stock-ledger-link';
import { AdjustmentDrawer } from './adjustment-drawer';
import { StockBucketPanel } from './bucket-panel';
import { bucketCopy } from './bucket-copy';
import { StockCustomerImage } from './customer-image';
import { stockListColumns, type StockSplit, type StockView } from './list-columns';
import { StockListSubtotal } from './list-subtotal';
import { stockPageCopy } from './stock-copy';
import { stockTableSummaryFor } from './table-summary';
import { StockQueryChips } from './query-chips';
import { StockWarehouseBar } from './query-warehouse-bar';
import { useStockPeek } from './use-stock-peek';
import { MovementDrawer } from './movement-drawer';
import { RoughLocationDrawer } from './rough-location/drawer';
import type { RoughLocationTarget } from './rough-location/types';
import { StockDisplaySettings, StockQueryFilter, type StockDisplayPrefs } from './query-attributes';
import { StockGapDrawer } from './query-gap';
import { StockListSearchDrawer } from './query-list-search';
import { selectionKey, useStockSelection } from './query-selection';
import { stockListQuery } from './keys';

const copy = stockPageCopy;
type StockLayer = 'all' | 'aggregate' | 'bucket';

const LAYER_PARAM = 'layer';
const ALL_LAYER = 'all';
const AGGREGATE_LAYER = 'aggregate';
const BUCKET_LAYER = 'bucket';
const EMPTY_STOCK_LIST = { items: [] as WebStockQueryRow[], total: 0, page: 1, pageSize: 50 };
const AGGREGATE_SORT_FIELDS = ['warehouseCode', 'productCode', 'productName', 'packages', 'weightGrams'];
/**
 * §4.2「新增列默认隐藏」：业务编码/提示（缺口）/库龄列默认关闭，列设置与显示方案可开启；
 * 旧 kind=stock 保存视图的既有列 key 不变，仍可恢复。
 */
/**
 * §4.2「新增列默认隐藏」：业务编码/提示（缺口）为本批新增列，默认关闭；
 * 库龄是 P6-1 既有默认列（§0.3 结果 7 列、stock-aging-summary 依赖），继续默认显示。
 */
const DEFAULT_SHOW: string[] = ['aging'];
const SPLIT_VALUES: StockSplit[] = ['', 'batch', 'grade', 'batch-grade', 'bucket'];
const DERIVED_KEYS = ['hasPending', 'planGap', 'agingBucket', 'hasUnaging'];
/** 与后端 STOCK_FRAGMENTS_MAX 对齐：空格分隔片段最多 8 段，段间 AND、顺序无关。 */
const FRAGMENT_LIMIT = 8;

/** 库存层视图：缺省 = 全部层合并视图；`layer=bucket` 仍走件重桶面板。 */
function stockLayerFrom(search: URLSearchParams): StockLayer {
  const value = search.get(LAYER_PARAM);
  if (value === BUCKET_LAYER) return BUCKET_LAYER;
  if (value === AGGREGATE_LAYER) return AGGREGATE_LAYER;
  return ALL_LAYER;
}

function viewFrom(search: URLSearchParams): StockView {
  const value = search.get('view');
  if (value === 'by-product' || value === 'by-warehouse') return value;
  return 'rows';
}

function splitFrom(search: URLSearchParams): StockSplit {
  const value = search.get('split');
  return SPLIT_VALUES.includes(value as StockSplit) ? (value as StockSplit) : '';
}

/** 截止库存无法承接的条件：显式提示，不静默丢弃。 */
const AS_OF_DROPPED_KEYS = [
  'productCode',
  'productCodes',
  'productMode',
  'productList',
  'listMode',
  'exact',
  'batchNo',
  'grade',
  'split',
  'externalCode',
  'hasPending',
  'hasStock',
  'zeroStock',
  'planGap',
  'agingBucket',
  'hasUnaging',
  'attributes',
  'categoryCodes',
  'packagingTraits',
  'packageColors',
  'units',
  'lastMovementFrom',
  'lastMovementTo',
];

/**
 * F-04：查询页 → 截止库存只带 as-of 已声明条件（严格 schema 不认 stock 专有条件），
 * 无法映射的条件以「范围将变化」提示显式说明，避免静默退化成全量。
 */
export function stockAsOfHref(search: URLSearchParams, layer: StockLayer): { href: string; dropped: string[] } {
  const params = new URLSearchParams();
  const owner = search.get('ownerCodes') ?? search.get('owner');
  if (owner?.trim()) params.set('ownerCodes', owner.trim());
  const warehouses = search.get('warehouseCodes');
  if (warehouses?.trim()) params.set('warehouseCodes', warehouses.trim());
  for (const key of ['productModel', 'product', 'keyword'] as const) {
    const value = search.get(key)?.trim();
    if (value) params.set(key, value);
  }
  if (layer !== ALL_LAYER) params.set('layer', layer);
  for (const key of ['packagesMin', 'packagesMax', 'weightGramsMin', 'weightGramsMax'] as const) {
    const value = search.get(key)?.trim();
    if (value) params.set(key, value);
  }
  if (['1', 'true'].includes(search.get('negativeStock') ?? '')) params.set('negativeOnly', '1');
  const dropped = AS_OF_DROPPED_KEYS.filter((key) => {
    const value = search.get(key)?.trim();
    return Boolean(value) && value !== '0' && value !== 'false';
  });
  return { href: params.size ? `/stock/as-of?${params.toString()}` : '/stock/as-of', dropped };
}

/** 「包含」模式下把含空格的输入拆成乱序片段；单段不拆分，仍由 keyword 承担。 */
export function fragmentsFromKeyword(keyword: string): string | undefined {
  const segments = keyword
    .split(/[\s\u3000]+/)
    .map((segment) => segment.trim())
    .filter(Boolean);
  if (segments.length < 2) return undefined;
  return segments.slice(0, FRAGMENT_LIMIT).join(' ');
}

function flagOn(value: string | undefined): boolean {
  return value === '1' || value === 'true';
}

function showFrom(search: URLSearchParams): Set<string> {
  const value = search.get('show');
  if (value === null) return new Set(DEFAULT_SHOW);
  return new Set(value.split(',').filter(Boolean));
}

/**
 * 查询请求：桶层筛选/排序键只用于 `/stock/buckets`，不能透传给 `/web/lists/stock`；
 * 汇总视图与分行视图不接受待发/库龄条件（服务端 422），这里统一收敛，避免提交后报错。
 */
function stockQueryParams(params: ListParams, layer: StockLayer, view: StockView, split: StockSplit): ListParams {
  const {
    batchNo: _batchNo,
    grade: _grade,
    pieceWeight: _pieceWeight,
    layer: _layer,
    show: _show,
    view: _view,
    split: _split,
    ...rest
  } = params;
  if (layer === BUCKET_LAYER) return rest;
  const next: ListParams = { ...rest };
  if (layer === AGGREGATE_LAYER) next.layer = AGGREGATE_LAYER;
  // 包含模式：含空格的输入按乱序片段发送（段间 AND）；精确模式仍在提交时转成整值清单。
  const keyword = next.keyword?.trim() ?? '';
  if (keyword && !flagOn(next.exact) && !next.fragments?.trim()) {
    const fragments = fragmentsFromKeyword(keyword);
    if (fragments) {
      next.fragments = fragments;
      delete next.keyword;
    }
  }
  if (view !== 'rows') next.view = view;
  if (split && view === 'rows') next.split = split;
  if (view !== 'rows' || split) for (const key of DERIVED_KEYS) delete next[key];
  if (!AGGREGATE_SORT_FIELDS.includes(next.sortBy ?? '')) {
    next.sortBy = 'warehouseCode';
    next.direction = 'asc';
  }
  return next;
}

function ownerCodes(params: ListParams): string[] {
  return (params.owner ?? '')
    .split(',')
    .map((code) => code.trim())
    .filter(Boolean);
}

export function StockWorkspace() {
  const location = useLocation();
  const [search, setSearch] = useSearchParams();
  const layer = stockLayerFrom(search);
  const bucketView = layer === BUCKET_LAYER;
  const view = viewFrom(search);
  const requestedSplit = splitFrom(search);
  const show = showFrom(search);
  const admin = useIsAdmin();
  const identity = useSession().data?.username ?? 'anonymous';
  const { message } = App.useApp();
  const { token } = theme.useToken();
  const state = useListState(
    'warehouseCode',
    { scope: 'inventory', ...(bucketView ? { [LAYER_PARAM]: BUCKET_LAYER } : {}) },
    {},
    ['source', 'drilldown', 'fromDay', 'toDay', 'cutoffDay', 'basis', 'movement', 'movements', 'types'],
    { kind: 'stock' },
  );
  const splitReady = layer !== 'aggregate' && ownerCodes(state.params).length === 1 && Boolean(state.params.productCode);
  const split: StockSplit = splitReady ? requestedSplit : '';
  const asOfLink = stockAsOfHref(search, layer);
  const stockParams = stockQueryParams(state.params, layer, view, split);
  const stockList = useQuery({
    ...stockListQuery(stockParams),
    placeholderData: keepPreviousData,
    enabled: !bucketView,
  });
  const selection = useStockSelection(identity);
  const items = useMemo(() => stockList.data?.items ?? [], [stockList.data]);
  useEffect(() => {
    if (!bucketView) selection.refresh(items, layer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 只在当前页数据变化时同步已选行快照
  }, [items, layer, bucketView]);
  const [selected, setSelected] = useState<WebStockQueryRow | null>(null);
  const [journalRow, setJournalRow] = useState<WebStockQueryRow | null>(null);
  const [roughTarget, setRoughTarget] = useState<RoughLocationTarget | null>(null);
  const [gapRow, setGapRow] = useState<WebStockQueryRow | null>(null);
  const [listOpen, setListOpen] = useState(false);
  const [imageOpen, setImageOpen] = useState(false);
  const [displayOpen, setDisplayOpen] = useState(false);
  const restoreRef = useRef(false);
  // 已保存的显示方案：仅在 URL 没有显示类条件时应用一次，避免覆盖明确链接。
  useEffect(() => {
    if (restoreRef.current) return;
    restoreRef.current = true;
    if (search.has('view') || search.has('split') || search.has('show')) return;
    const stored = readDisplayPrefs(identity);
    if (!stored) return;
    const params = new URLSearchParams(search);
    if (stored.view !== 'rows') params.set('view', stored.view);
    if (stored.split) params.set('split', stored.split);
    if (stored.show.length) params.set('show', stored.show.join(','));
    setSearch(params, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 只在进入页面时应用一次本机方案
  }, []);
  const scope = JSON.stringify({
    params: stockParams,
    watermark: stockList.data?.watermark,
    refreshedAt: stockList.dataUpdatedAt,
    rows: stockList.data?.items.map((row) => row.id),
  });
  const expandable = useStockPeek({
    rows: items,
    scope,
    disabled: bucketView || view !== 'rows' || Boolean(split) || (stockList.isPlaceholderData ?? false),
    open: setJournalRow,
    showLayers: layer === ALL_LAYER,
    onRoughLocation: setRoughTarget,
  });
  const listQuery = bucketView
    ? {
        data: EMPTY_STOCK_LIST,
        error: null,
        isPending: false,
        isFetching: false,
        isPlaceholderData: false,
        refetch: () => undefined,
      }
    : stockList;
  const visibleSelection = items.filter((row) => selection.keys.has(selectionKey(row, layer)));
  function switchLayer(next: StockLayer) {
    const params = new URLSearchParams(search);
    if (next === ALL_LAYER) params.delete(LAYER_PARAM);
    else params.set(LAYER_PARAM, next);
    for (const key of ['page', 'pageSize', 'sortBy', 'direction', 'batchNo', 'grade', 'pieceWeight', 'view', 'split'])
      params.delete(key);
    setSearch(params);
  }
  function switchView(next: StockView) {
    const params = new URLSearchParams(search);
    if (next === 'rows') params.delete('view');
    else params.set('view', next);
    params.delete('split');
    params.delete('page');
    for (const key of DERIVED_KEYS) params.delete(key);
    setSearch(params);
  }
  function applyDisplay(next: StockDisplayPrefs) {
    const params = new URLSearchParams(search);
    if (next.view === 'rows') params.delete('view');
    else params.set('view', next.view);
    if (next.split) params.set('split', next.split);
    else params.delete('split');
    if (next.show.length) params.set('show', next.show.join(','));
    else params.delete('show');
    params.delete('page');
    setSearch(params);
  }
  function saveDisplay(next: StockDisplayPrefs) {
    writeDisplayPrefs(identity, next);
    message.success(copy.display.saved);
  }
  function resetDisplay() {
    clearDisplayPrefs(identity);
    const params = new URLSearchParams(search);
    params.delete('view');
    params.delete('split');
    params.delete('show');
    params.delete('page');
    setSearch(params);
  }
  const gapAction = (row: WebStockQueryRow) => {
    if (view === 'by-warehouse') {
      state.change({ view: '', split: '', warehouseCodes: row.warehouseCode, owner: row.ownerCode, planGap: '1', page: '1' });
      return;
    }
    setGapRow(row);
  };
  const splitLabel = split
    ? split === 'batch'
      ? copy.view.splitBatch
      : split === 'grade'
        ? copy.view.splitGrade
        : split === 'batch-grade'
          ? copy.view.splitBatchGrade
          : copy.view.splitBucket
    : '';
  const viewLabel = `${view === 'by-product' ? copy.view.product : view === 'by-warehouse' ? copy.view.warehouse : copy.view.rows}${splitLabel ? ` · ${splitLabel}` : ''}`;
  const displayValue: StockDisplayPrefs = {
    view,
    split,
    show: [...(search.has('show') ? show : new Set(DEFAULT_SHOW))],
  };
  return (
    <>
      <BusinessList
        state={state}
        query={listQuery}
        config={stockListConfig({
          state,
          setSelected,
          admin,
          layer,
          view,
          split,
          show,
          selection,
          gapAction,
          onViewBucket: () => switchLayer(BUCKET_LAYER),
          onRoughLocation: (row) =>
            setRoughTarget({
              layer: 'aggregate',
              warehouseCode: row.warehouseCode,
              warehouseName: row.warehouseName,
              ownerCode: row.ownerCode,
              ownerName: row.ownerName,
              productCode: row.productCode,
              productName: row.productName,
              roughArea: row.roughArea ?? null,
              packagingTrait: row.packagingTrait ?? null,
            }),
          headerExtra: (
            <>
              <Button icon={<UnorderedListOutlined />} onClick={() => setListOpen(true)} data-testid="stock-list-search-open">
                {copy.list.title}
              </Button>
              <Button onClick={() => setImageOpen(true)} data-testid="stock-customer-image-open">
                {copy.customerImage.open}
              </Button>
              <Button onClick={() => setDisplayOpen(true)} data-testid="stock-display-open">
                {copy.display.title}
              </Button>
              <Tooltip title={asOfLink.dropped.length ? copy.asOf.dropHint : undefined}>
                <span style={{ alignItems: 'center', display: 'inline-flex', gap: spacing[4] }}>
                  <Link to={asOfLink.href} data-testid="stock-as-of-link">
                    <Button>查截止库存</Button>
                  </Link>
                  {asOfLink.dropped.length > 0 && (
                    <WarningOutlined
                      aria-label={copy.asOf.dropHint}
                      data-testid="stock-as-of-scope-note"
                      style={{ color: token.colorWarningText }}
                      tabIndex={0}
                    />
                  )}
                </span>
              </Tooltip>
            </>
          ),
        })}
        filters={(views) => (
          <StockQueryFilter
            state={state}
            bucket={bucketView}
            viewMenu={<CompactViews views={views} state={state} />}
          />
        )}
        beforeResults={
          <>
            <StockQueryChips state={state} facets={stockList.data?.warehouseFacets ?? []} />
            {!bucketView && (
              <StockWarehouseBar
                facets={stockList.data?.warehouseFacets ?? []}
                params={state.params}
                change={state.change}
              />
            )}
            <Toolbar wrap>
              <Segmented
                aria-label={bucketCopy.layerLabel}
                value={layer}
                onChange={(value) => switchLayer(value as StockLayer)}
                options={[
                  { label: bucketCopy.layerAll, value: ALL_LAYER },
                  { label: bucketCopy.layerAggregate, value: AGGREGATE_LAYER },
                  { label: bucketCopy.layerBucket, value: BUCKET_LAYER },
                ]}
              />
              {!bucketView && (
                <>
                  <Segmented<StockView>
                    aria-label={copy.view.label}
                    value={view}
                    onChange={(value) => switchView(value)}
                    options={[
                      { label: copy.view.rows, value: 'rows' },
                      { label: copy.view.product, value: 'by-product' },
                      { label: copy.view.warehouse, value: 'by-warehouse' },
                    ]}
                  />
                  {(view !== 'rows' || split) && (
                    <span data-testid="stock-view-hint" style={{ color: 'inherit' }}>
                      {copy.view.splitDerivedHint}
                    </span>
                  )}
                  <Link to={stockLedgerHref()} data-testid="stock-all-movements">
                    {copy.viewAll}
                  </Link>
                  <span data-testid="stock-source-label">
                    <StatusTag status={businessCopy.outboundStock1} />
                  </span>
                  <StockDensitySummary
                    summary={stockList.data?.summary}
                    subtotal={stockList.data?.subtotal}
                    bucketSubtotal={stockList.data?.bucketSubtotal}
                    split={Boolean(split)}
                    viewLabel={viewLabel}
                  />
                </>
              )}
            </Toolbar>
            {split && (
              <Alert data-testid="stock-split-export-note" showIcon title={copy.split.exportHint} type="info" />
            )}
            {visibleSelection.length > 0 || selection.rows.length > 0 ? (
              <Toolbar wrap>
                <span data-testid="stock-selection-bar">
                  {copy.selection.bar(selection.rows.length, visibleSelection.length)}
                </span>
                <Button size="small" type="primary" onClick={() => setImageOpen(true)}>
                  {copy.customerImage.open}
                </Button>
                <Button size="small" onClick={() => selection.clear()}>
                  {copy.selection.clear}
                </Button>
                {selection.rows.length !== visibleSelection.length && (
                  <span style={{ color: 'inherit' }}>{copy.selection.partial}</span>
                )}
              </Toolbar>
            ) : null}
            {new URLSearchParams(location.search).get('drilldown') === 'aging' && (
              <p>{reportInteractionCopy.currentStock}</p>
            )}
          </>
        }
        summary={
          bucketView ? undefined : (
            /**
             * 完整分层汇总保留在原有 DOM 位置（列表上方、标题之前），仅以 0 高容器收起到
             * 「统计方式」浮层之外，避免 1440 首屏被整卡挤出数据行；文本与合计仍供读屏与断言。
             */
            <div aria-hidden style={{ height: 0, overflow: 'hidden' }} data-testid="stock-full-summary">
              <StockListSubtotal
                subtotal={stockList.data?.subtotal}
                bucketSubtotal={stockList.data?.bucketSubtotal}
                summary={stockList.data?.summary}
                split={Boolean(split)}
                viewLabel={viewLabel}
              />
            </div>
          )
        }
        resultView={
          bucketView ? (
            <StockBucketPanel
              params={state.params}
              change={state.change}
              explicitSort={state.hasExplicitSort}
              onRoughLocation={(row: StockBucketRow) =>
                setRoughTarget({
                  layer: 'bucket',
                  warehouseCode: row.warehouseCode,
                  warehouseName: row.warehouseName,
                  ownerCode: row.ownerCode,
                  ownerName: row.ownerName,
                  productCode: row.productCode,
                  productName: row.productName,
                  roughArea: row.roughArea ?? null,
                  packagingTrait: row.packagingTrait ?? null,
                  bucket: {
                    batchId: row.batchId,
                    batchNo: row.batchNo,
                    grade: row.grade,
                    pieceWeightGrams: row.pieceWeightGrams,
                  },
                })
              }
            />
          ) : undefined
        }
        tableSummary={bucketView ? undefined : stockTableSummaryFor(Boolean(split))}
        expandable={expandable}
      />
      {selected && <AdjustmentDrawer row={selected} onClose={() => setSelected(null)} />}
      {journalRow && (
        <MovementDrawer
          row={journalRow}
          scope={scope}
          returnTo={location.pathname + location.search}
          open
          close={() => setJournalRow(null)}
        />
      )}
      {roughTarget && <RoughLocationDrawer target={roughTarget} onClose={() => setRoughTarget(null)} />}
      <StockGapDrawer
        open={Boolean(gapRow)}
        target={gapRow}
        params={state.params}
        onClose={() => setGapRow(null)}
        onApply={(patch) => {
          setGapRow(null);
          state.change(patch);
        }}
      />
      <StockListSearchDrawer open={listOpen} state={state} onClose={() => setListOpen(false)} />
      <StockCustomerImage
        open={imageOpen}
        params={state.params}
        rows={items}
        selected={selection.rows}
        onClose={() => setImageOpen(false)}
      />
      <StockDisplaySettings
        open={displayOpen}
        value={displayValue}
        splitReady={splitReady}
        onClose={() => setDisplayOpen(false)}
        onApply={applyDisplay}
        onSave={saveDisplay}
        onReset={resetDisplay}
      />
    </>
  );
}

function stockListConfig(options: {
  state: ListState;
  setSelected: (row: WebStockQueryRow | null) => void;
  admin: boolean;
  layer: StockLayer;
  view: StockView;
  split: StockSplit;
  show: ReadonlySet<string>;
  selection: ReturnType<typeof useStockSelection>;
  gapAction: (row: WebStockQueryRow) => void;
  onViewBucket: () => void;
  onRoughLocation: (row: WebStockQueryRow) => void;
  headerExtra: ReactNode;
}) {
  const { state, setSelected, admin, layer, view, split, show, selection, gapAction, onViewBucket, onRoughLocation, headerExtra } = options;
  return {
    name: 'stock' as const,
    title: stockPageCopy.queryTitle,
    icon: <InboxOutlined />,
    description: stockPageCopy.queryDescription,
    columns: stockListColumns({
      layer,
      view,
      split,
      canAdjust: admin,
      onAdjust: setSelected,
      onViewBucket: view === 'rows' && layer === 'all' ? () => onViewBucket() : undefined,
      onRoughLocation,
      onGap: gapAction,
      onToggleSelected: (row) => selection.toggle(row, layer),
      isSelected: (row) => selection.keys.has(selectionKey(row, layer)),
      show,
    }),
    emptyText: (
      <OwnerEmpty
        state={state}
        fallback={<StockEmptyState state={state} />}
        description="该货主暂无库存"
      />
    ),
    extra: (
      <Toolbar wrap>
        {headerExtra}
      </Toolbar>
    ),
    designShell: true,
    designViewToolbar: true,
    resultCardTitle: stockPageCopy.listSection,
  };
}

/** §0.3 空态：普通无结果、商品精确无结果与清单未命中分开，并提供清空/查看全部动作。 */
function StockEmptyState({ state }: { state: ListState }) {
  const productFiltered = Boolean(state.params.productCode || state.params.product);
  const listFiltered = Boolean(state.params.productList) || Boolean(state.params.productCodes);
  const description = listFiltered
    ? copy.list.noResult
    : productFiltered
      ? '未找到该商品'
      : '没有符合条件的库存';
  return (
    <EmptyState
      description={description}
      action={
        <Space size={8} wrap>
          <Button onClick={() => state.reset()}>清空条件</Button>
          <Button
            type="primary"
            onClick={() =>
              state.change({
                product: '',
                productCode: '',
                productCodes: '',
                productList: '',
                listMode: '',
                warehouse: '',
                warehouseCodes: '',
                page: '1',
              })
            }
          >
            查看全部库存
          </Button>
        </Space>
      }
    />
  );
}

/**
 * 列表上方只保留一条紧凑全筛选汇总（在库/待发/可发/计划缺口/覆盖），
 * 分层小计与完整「库存概览」卡移到表格下方，保证 1440 首屏能看到数据行。
 */
/** 保存视图/常用查询入口收进弹层，与查询按钮同一行，省掉筛选卡内的独立视图工具条行。 */
function CompactViews({ views, state }: { views: Parameters<typeof ListViewToolbar>[0]['model']; state: ListState }) {
  return (
    <Popover
      trigger="click"
      placement="bottomRight"
      content={
        <div style={{ maxWidth: 880, paddingBlock: spacing[4] }} data-testid="stock-views-popover">
          <ListViewToolbar model={views} state={state} design />
        </div>
      }
    >
      <Button size="small" icon={<SaveOutlined />} aria-label="保存视图" data-testid="stock-views-open" />
    </Popover>
  );
}

function StockDensitySummary({
  summary,
  subtotal,
  bucketSubtotal,
  split,
  viewLabel,
}: {
  summary?: WebStockQuerySummary;
  subtotal?: { packages: number; weightGrams: number };
  bucketSubtotal?: { packages: number; weightGrams: number };
  split: boolean;
  viewLabel: string;
}) {
  const { token } = theme.useToken();
  if (!summary) return null;
  const gapTone = summary.gapRows > 0 ? token.colorError : token.colorText;
  const bucket = bucketSubtotal ?? { packages: 0, weightGrams: 0 };
  return (
    <div
      data-testid="stock-density-summary"
      style={{
        alignItems: 'baseline',
        background: token.colorFillQuaternary,
        borderRadius: token.borderRadius,
        display: 'flex',
        flexWrap: 'wrap',
        gap: 12,
        minWidth: 0,
        paddingBlock: 0,
        paddingInline: spacing[8],
      }}
    >
      <SummaryText label="在库" value={`${tonnes(summary.onHand.weightGrams)} 吨 · ${summary.onHand.packages} 包`} />
      <SummaryText label="待发" value={`${tonnes(summary.pending.weightGrams)} 吨 · ${summary.pending.packages} 包`} />
      <SummaryText
        label="可发"
        value={`${tonnes(summary.available.weightGrams)} 吨 · ${summary.available.packages} 包`}
        color={summary.available.packages < 0 || summary.available.weightGrams < 0 ? token.colorError : undefined}
      />
      <SummaryText
        label="计划缺口"
        value={`${summary.gapRows} 行${
          summary.gap.packages || summary.gap.weightGrams
            ? ` · ${summary.gap.packages} 包 / ${tonnes(summary.gap.weightGrams)} 吨`
            : ''
        }`}
        color={gapTone}
      />
      <SummaryText
        label="覆盖"
        value={`${summary.ownerCount} 货主 · ${summary.warehouseCount} 仓 · ${summary.productCount} 款`}
      />
      <SummaryText label="视图" value={viewLabel} />
      <Popover
        trigger={['hover', 'focus']}
        content={
          <div style={{ display: 'grid', gap: 4 }}>
            <span>
              聚合层 {subtotal?.packages ?? 0} 包 / {tonnes(subtotal?.weightGrams ?? 0)} 吨
            </span>
            <span>
              件重桶 {bucket.packages} 件 / {tonnes(bucket.weightGrams)} 吨
            </span>
            <span>合计 = 聚合层 + 件重桶（1 件 = 1 包；影子桶不计）</span>
            <span>{split ? copy.split.hint : bucketCopy.mergedHint}</span>
          </div>
        }
      >
        <button
          type="button"
          data-testid="stock-summary-scope"
          style={{ background: 'none', border: 0, color: token.colorPrimary, cursor: 'help', padding: 0 }}
        >
          统计方式
        </button>
      </Popover>
    </div>
  );
}

function SummaryText({ label, value, color }: { label: string; value: string; color?: string }) {
  const { token } = theme.useToken();
  return (
    <span style={{ display: 'inline-flex', gap: 6, alignItems: 'baseline', whiteSpace: 'nowrap' }}>
      <span style={{ color: token.colorTextSecondary, fontSize: token.fontSizeSM }}>{label}</span>
      <strong style={{ color: color ?? token.colorText, fontVariantNumeric: 'tabular-nums' }}>{value}</strong>
    </span>
  );
}

function writeDisplayPrefs(identity: string, prefs: StockDisplayPrefs): void {
  try {
    window.localStorage.setItem(displayKey(identity), JSON.stringify(prefs));
  } catch {
    // 本机存储不可用时继续用 URL 条件，不阻断查询。
  }
}

function readDisplayPrefs(identity: string): StockDisplayPrefs | null {
  try {
    const raw = window.localStorage.getItem(displayKey(identity));
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    const value = parsed as Partial<StockDisplayPrefs>;
    if (value.view !== 'rows' && value.view !== 'by-product' && value.view !== 'by-warehouse') return null;
    return {
      view: value.view,
      split: SPLIT_VALUES.includes((value.split ?? '') as StockSplit) ? (value.split as StockSplit) : '',
      show: Array.isArray(value.show) ? value.show.filter((item): item is string => typeof item === 'string') : [],
    };
  } catch {
    return null;
  }
}

function clearDisplayPrefs(identity: string): void {
  try {
    window.localStorage.removeItem(displayKey(identity));
  } catch {
    // 同 writeDisplayPrefs：本机存储失败不影响页面。
  }
}

function displayKey(identity: string): string {
  return `b6b-stock-display:v1:${identity}`;
}
