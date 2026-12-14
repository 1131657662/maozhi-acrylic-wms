import { useEffect, useMemo, useRef, useState, type Key, type ReactNode } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { InboxOutlined, SaveOutlined, UnorderedListOutlined, WarningOutlined } from '@ant-design/icons';
import { Alert, App, Button, Modal, Popover, Segmented, Space, Tag, theme, Tooltip } from 'antd';
import { Link, useLocation, useNavigate, useSearchParams } from '@umijs/max';
import {
  defaultStockDisplayPlan,
  tonnes,
  webStockQueryListSchema,
  type StockBucketRow,
  type StockDisplayPlanConfig,
  type WebStockQueryRow,
  type WebStockQuerySummary,
} from '@wms/contracts';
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
import {
  StockCustomerImage,
  type CustomerImageListScope,
  type CustomerImageRange,
} from './customer-image';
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
import {
  recheckStockSelection,
  rowsToSelection,
  selectionCells,
  selectionKey,
  selectionSummary,
  useStockSelection,
  type SelectionOrigin,
  type SelectedStockRow,
} from './query-selection';
import { stockDisplayPlanQuery, stockListQuery } from './keys';
import { request } from '../../api/client';

const copy = stockPageCopy;
type StockLayer = 'all' | 'aggregate' | 'bucket';

const LAYER_PARAM = 'layer';
const ALL_LAYER = 'all';
const AGGREGATE_LAYER = 'aggregate';
const BUCKET_LAYER = 'bucket';
const EMPTY_STOCK_LIST = { items: [] as WebStockQueryRow[], total: 0, page: 1, pageSize: 50 };
const AGGREGATE_SORT_FIELDS = ['warehouseCode', 'productCode', 'productName', 'packages', 'weightGrams'];
const SELECTION_CELLS_MAX = 200;
/**
 * §4.2「新增列默认隐藏」：业务编码/提示（缺口）为本批新增列，默认关闭；
 * 库龄是 P6-1 既有默认列（§0.3 结果 7 列、stock-aging-summary 依赖），继续默认显示。
 */
const DEFAULT_SHOW: string[] = ['aging'];
const SPLIT_VALUES: StockSplit[] = ['', 'batch', 'grade', 'batch-grade', 'bucket'];
const DERIVED_KEYS = ['hasPending', 'planGap', 'agingBucket', 'hasUnaging'];
/** 与后端 STOCK_FRAGMENTS_MAX 对齐：空格分隔片段最多 8 段，段间 AND、顺序无关。 */
const FRAGMENT_LIMIT = 8;
const SPLIT_FROM_GROUP: Record<string, StockSplit> = {
  batch: 'batch',
  grade: 'grade',
  batch_grade: 'batch-grade',
  bucket: 'bucket',
};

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

/** 截止库存无法承接的条件：显式提示，不静默丢弃；精确商品与搜索条件可承接。 */
const AS_OF_DROPPED_KEYS = [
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
 * 查询页 → 截止库存（P19 §4.6）：
 * - 精确保留仓库+货主+商品（`cells` 仅在查询 URL 自带 cells 时转发，不做仓库×商品笛卡尔积）；
 * - 单选/多选商品转 `productCodes` 精确商品身份（不再转发模糊 `productCode`）；
 * - 原范围含批号/等级/逐桶/单层时带 `from` 标记整款全部层范围变化，由截止页提示；
 * - 无法承接的条件仍以 `dropped` 显式提示，不静默退化成全量。
 */
export function stockAsOfHref(
  search: URLSearchParams,
  layer: StockLayer,
): { href: string; dropped: string[]; rangeChange: boolean } {
  const params = new URLSearchParams();
  const owner = search.get('ownerCodes') ?? search.get('owner');
  if (owner?.trim()) params.set('ownerCodes', owner.trim());
  const warehouses = search.get('warehouseCodes');
  if (warehouses?.trim()) params.set('warehouseCodes', warehouses.trim());
  for (const key of ['productModel', 'keyword', 'searchText', 'searchField', 'searchExact'] as const) {
    const value = search.get(key)?.trim();
    if (value) params.set(key, value);
  }
  const rawProductCodes = search.get('productCodes')?.trim();
  const singleProductCode = search.get('productCode')?.trim();
  const codes = [...new Set([...(rawProductCodes ? rawProductCodes.split(',') : []), ...(singleProductCode ? [singleProductCode] : [])].map((code) => code.trim()).filter(Boolean))];
  let overLimit = false;
  if (codes.length) {
    if (codes.length <= SELECTION_CELLS_MAX) params.set('productCodes', codes.join(','));
    else overLimit = true;
  } else {
    const product = search.get('product')?.trim();
    if (product) params.set('product', product);
  }
  if (layer !== ALL_LAYER) params.set('layer', layer);
  const batchNo = search.get('batchNo')?.trim();
  const grade = search.get('grade')?.trim();
  const split = search.get('split')?.trim();
  let from: string | undefined;
  if (batchNo) from = 'batch';
  else if (grade) from = 'grade';
  else if (split === 'bucket') from = 'bucket';
  else if (layer !== ALL_LAYER) from = 'layer';
  if (from) params.set('from', from);
  for (const key of ['packagesMin', 'packagesMax', 'weightGramsMin', 'weightGramsMax'] as const) {
    const value = search.get(key)?.trim();
    if (value) params.set(key, value);
  }
  if (['1', 'true'].includes(search.get('negativeStock') ?? '')) params.set('negativeOnly', '1');
  const dropped = AS_OF_DROPPED_KEYS.filter((key) => {
    const value = search.get(key)?.trim();
    return Boolean(value) && value !== '0' && value !== 'false';
  });
  if (overLimit) dropped.push('productCodes');
  return { href: params.size ? `/stock/as-of?${params.toString()}` : '/stock/as-of', dropped, rangeChange: Boolean(from) };
}

/**
 * 按已选查截止入口：只读跳转 `/stock/as-of?cells=...&from=selection`（≤200 个精确组合；
 * 超限明确提示分批，不截断；批号/等级/逐桶/单层选择标记整款全部层范围变化）。
 */
/**
 * T36：把当前查询的筛选级范围来源（批号/等级/逐桶/单层）转为可写入 from 的标记。
 * 分仓明细行不带 batch/grade/layer 属性，必须由查询条件补足，避免按已选查截止静默扩范围且无提示。
 */
export function selectionOriginFrom(params: ListParams, layer: string): SelectionOrigin | undefined {
  const split = params.split?.trim() ?? '';
  if (params.pieceWeight?.trim() || split === 'bucket') return 'bucket';
  if (params.batchNo?.trim() || split === 'batch' || split === 'batch-grade') return 'batch';
  if (params.grade?.trim() || split === 'grade') return 'grade';
  if (layer !== ALL_LAYER) return 'layer';
  return undefined;
}

export function stockAsOfSelectionHref(
  rows: SelectedStockRow[],
  scope?: { params?: ListParams; layer?: string },
): {
  href: string | null;
  cells: number;
  ranges: boolean;
  from: string;
} {
  const cells = selectionCells(rows);
  const origin = scope ? selectionOriginFrom(scope.params ?? {}, scope.layer ?? ALL_LAYER) : undefined;
  const rowOrigins = new Set(rows.map((row) => row.originFrom).filter(Boolean));
  const bucket =
    rows.some((row) => row.pieceWeightGrams !== undefined) ||
    rowOrigins.has('bucket') ||
    origin === 'bucket';
  const batch =
    rows.some((row) => row.batchNo != null) ||
    rowOrigins.has('batch') ||
    origin === 'batch';
  const grade =
    rows.some((row) => row.grade != null) ||
    rowOrigins.has('grade') ||
    origin === 'grade';
  const layerChange =
    rows.some((row) => row.layer !== ALL_LAYER) ||
    rowOrigins.has('layer') ||
    origin === 'layer';
  const ranges = bucket || batch || grade || layerChange;
  // F-07：按已选且含批号/等级/逐桶/单层时，把范围变化标记写入可恢复的 from（服务端据此产出
  // batchWarning，页头/预览/单家/刷新一致）；否则保持 from=selection。
  const from = bucket ? 'bucket' : batch ? 'batch' : grade ? 'grade' : layerChange ? 'layer' : 'selection';
  if (!cells.length) return { href: null, cells: 0, ranges, from };
  if (cells.length > SELECTION_CELLS_MAX) return { href: null, cells: cells.length, ranges, from };
  const params = new URLSearchParams({ cells: JSON.stringify(cells), from });
  return { href: `/stock/as-of?${params.toString()}`, cells: cells.length, ranges, from };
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
 * P19：`onlyCells` 用于「只看已选」的精确 cells 视图（≤200，超限不发送）。
 */
function stockQueryParams(
  params: ListParams,
  layer: StockLayer,
  view: StockView,
  split: StockSplit,
): ListParams {
  const {
    pieceWeight: _pieceWeight,
    layer: _layer,
    show: _show,
    view: _view,
    split: _split,
    ...rest
  } = params;
  if (layer === BUCKET_LAYER) return rest;
  const next: ListParams = { ...rest };
  if (layer === AGGREGATE_LAYER) {
    next.layer = AGGREGATE_LAYER;
    // 聚合层没有批次/等级：忽略并显式提示（不静默把条件丢掉，也不提交 422）。
    delete next.batchNo;
    delete next.grade;
  }
  // 包含模式（旧 URL keyword）：含空格的输入按乱序片段发送（段间 AND）；新 searchText 语义由服务端统一处理。
  const keyword = next.keyword?.trim() ?? '';
  if (keyword && !next.searchText && !flagOn(next.exact) && !next.fragments?.trim()) {
    const fragments = fragmentsFromKeyword(keyword);
    if (fragments) {
      next.fragments = fragments;
      delete next.keyword;
    }
  }
  if (view !== 'rows') next.view = view;
  if (split && view === 'rows') next.split = split;
  if (view !== 'rows' || split) for (const key of DERIVED_KEYS) delete next[key];
  delete next.cells;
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

/**
 * F-02：客户图「当前筛选」货主集合必须取自全筛选范围（服务端分页全量），不能用当前页推断；
 * 逐页循环到 total（每页 200），超出安全上限时显式报错而非静默截断。
 */
async function fetchStockOwners(params: ListParams): Promise<{ code: string; name: string }[]> {
  const owners = new Map<string, string>();
  const pageSize = 200;
  for (let page = 1; ; page += 1) {
    const data = await request(
      `/web/lists/stock?${new URLSearchParams({ ...params, page: String(page), pageSize: String(pageSize) })}`,
      webStockQueryListSchema,
    );
    for (const item of data.items) if (!owners.has(item.ownerCode)) owners.set(item.ownerCode, item.ownerName);
    if (data.items.length < pageSize || page * pageSize >= data.total) break;
    if (page >= 500) throw new Error(stockPageCopy.customerImage.ownersTooMany);
  }
  return [...owners.entries()].map(([code, name]) => ({ code, name }));
}

export function StockWorkspace() {
  const location = useLocation();
  const navigate = useNavigate();
  const [search, setSearch] = useSearchParams();
  const layer = stockLayerFrom(search);
  const bucketView = layer === BUCKET_LAYER;
  const view = viewFrom(search);
  const requestedSplit = splitFrom(search);
  const show = showFrom(search);
  const admin = useIsAdmin();
  const identity = useSession().data?.username ?? 'anonymous';
  const { message, modal } = App.useApp();
  const { token } = theme.useToken();
  const state = useListState(
    'warehouseCode',
    { scope: 'inventory', ...(bucketView ? { [LAYER_PARAM]: BUCKET_LAYER } : {}) },
    {},
    ['source', 'drilldown', 'fromDay', 'toDay', 'cutoffDay', 'basis', 'movement', 'movements', 'types'],
    { kind: 'stock' },
  );
  // P19 分行取消「仅单货主单商品」限制：全部层任意范围可分行；聚合层无批次/等级，禁用并说明。
  const splitReady = layer === ALL_LAYER;
  const split: StockSplit = splitReady ? requestedSplit : '';
  const asOfLink = stockAsOfHref(search, layer);
  const selection = useStockSelection(identity);
  const [onlySelected, setOnlySelected] = useState(false);
  const [rechecking, setRechecking] = useState(false);
  const selectionCellsNow = useMemo(() => selectionCells(selection.rows), [selection.rows]);
  const onlyCells =
    onlySelected && selectionCellsNow.length > 0 && selectionCellsNow.length <= SELECTION_CELLS_MAX
      ? JSON.stringify(selectionCellsNow)
      : undefined;
  // T36：筛选级批号/等级/桶/单层来源（行本身不带这些字段）随选择保留，供按已选查截止写 from。
  const selectionOrigin = selectionOriginFrom(state.params, layer);
  // F-01：「只看已选」只读视图下，页头查截止必须携带当前已选 cells（范围变化仍先确认），不得回退原筛选。
  const onlySelectedAsOf = onlyCells
    ? stockAsOfSelectionHref(selection.rows, { params: state.params, layer })
    : null;
  const headerAsOf = onlySelectedAsOf?.href
    ? { href: onlySelectedAsOf.href, dropped: asOfLink.dropped, rangeChange: onlySelectedAsOf.ranges }
    : asOfLink;
  // 「只看已选」是只读视图：按精确 cells 展示全部已选行（不受当前搜索/筛选影响），返回原查询即恢复。
  const stockParams = onlyCells
    ? ({
        scope: 'inventory',
        cells: onlyCells,
        page: '1',
        pageSize: state.params.pageSize ?? '50',
        sortBy: 'warehouseCode',
        direction: 'asc',
        ...(layer === AGGREGATE_LAYER ? { layer: AGGREGATE_LAYER } : {}),
      } satisfies ListParams)
    : stockQueryParams(state.params, layer, view, split);
  const tableView = onlyCells ? 'rows' : view;
  const tableSplit = onlyCells ? '' : split;
  const stockList = useQuery({
    ...stockListQuery(stockParams),
    placeholderData: keepPreviousData,
    enabled: !bucketView,
  });
  const items = useMemo(() => stockList.data?.items ?? [], [stockList.data]);
  useEffect(() => {
    if (!bucketView) selection.refresh(items, layer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 只在当前页数据变化时同步已选行快照
  }, [items, layer, bucketView]);
  useEffect(() => {
    if (onlySelected && (selection.rows.length === 0 || selectionCellsNow.length > SELECTION_CELLS_MAX)) setOnlySelected(false);
  }, [onlySelected, selection.rows.length, selectionCellsNow.length]);

  // 显示方案：通用方案 + 单货主有效方案；仓管员本页临时调整只存 state（不写服务端）。
  const filterOwners = ownerCodes(state.params);
  const planOwner = filterOwners.length === 1 ? filterOwners[0] : undefined;
  const planQuery = useQuery({ ...stockDisplayPlanQuery(planOwner), staleTime: 30_000 });
  const [tempPlan, setTempPlan] = useState<StockDisplayPlanConfig | null>(null);
  const serverPlan = useMemo<StockDisplayPlanConfig>(() => {
    const data = planQuery.data;
    if (!data) return defaultStockDisplayPlan();
    const owner = data.ownerEffective;
    if (owner && owner.source === 'override') {
      return {
        viewFields: owner.viewFields,
        shareFields: owner.shareFields,
        groupMode: owner.groupMode,
        stockBasis: owner.stockBasis,
        imageSplit: owner.imageSplit,
      };
    }
    return {
      viewFields: data.viewFields,
      shareFields: data.shareFields,
      groupMode: data.groupMode,
      stockBasis: data.stockBasis,
      imageSplit: data.imageSplit,
    };
  }, [planQuery.data]);
  const effectivePlan = tempPlan ?? serverPlan;
  const displayFields = useMemo(() => new Set(effectivePlan.viewFields), [effectivePlan]);
  const displayLabels = useMemo(
    () => new Map((planQuery.data?.fieldCatalog ?? []).map((item) => [item.fieldKey, item.label])),
    [planQuery.data],
  );
  const searchHighlight = useMemo(() => {
    const text = state.params.searchText?.trim();
    if (!text) return undefined;
    return { text, field: state.params.searchField ?? 'all', exact: flagOn(state.params.searchExact) };
  }, [state.params.searchText, state.params.searchField, state.params.searchExact]);

  const [selected, setSelected] = useState<WebStockQueryRow | null>(null);
  const [journalRow, setJournalRow] = useState<WebStockQueryRow | null>(null);
  const [roughTarget, setRoughTarget] = useState<RoughLocationTarget | null>(null);
  const [gapRow, setGapRow] = useState<WebStockQueryRow | null>(null);
  const [listOpen, setListOpen] = useState(false);
  const [listInitial, setListInitial] = useState<string | undefined>();
  const [imageOpen, setImageOpen] = useState(false);
  const [imagePreferred, setImagePreferred] = useState<CustomerImageRange | undefined>();
  const [imageListScope, setImageListScope] = useState<CustomerImageListScope | undefined>();
  const [compareOpen, setCompareOpen] = useState(false);
  const [displayOpen, setDisplayOpen] = useState(false);
  // F-02：当前筛选全范围货主集合（供客户图显式选择；仅当前页 1 家不得自动选定）。
  const imageOwnerParams = useMemo<ListParams>(() => {
    const next: ListParams = { scope: 'inventory' };
    for (const [key, value] of Object.entries(state.params)) {
      if (['page', 'pageSize', 'sortBy', 'direction', 'view', 'split', 'show', 'cells'].includes(key)) continue;
      if (value) next[key] = value;
    }
    return next;
  }, [state.params]);
  const imageOwnersKey = JSON.stringify(imageOwnerParams);
  const imageOwnersQuery = useQuery({
    queryKey: ['stock-image-owners', imageOwnersKey],
    queryFn: () => fetchStockOwners(JSON.parse(imageOwnersKey) as ListParams),
    enabled: imageOpen && !bucketView,
    staleTime: 0,
    retry: false,
  });
  const restoreRef = useRef(false);
  const planRestoreRef = useRef(false);
  // 已保存的本机列设置偏好：仅在 URL 没有显示类条件时应用一次，避免覆盖明确链接。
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
  // 显示方案默认分行：URL 无显式 split 时应用一次通用/货主有效方案（仅全部层）。
  useEffect(() => {
    if (planRestoreRef.current || !planQuery.data || bucketView) return;
    planRestoreRef.current = true;
    const current = new URLSearchParams(location.search);
    if (current.has('split') || current.has('view')) return;
    const target = SPLIT_FROM_GROUP[serverPlan.groupMode];
    if (!target || layer !== ALL_LAYER) return;
    current.set('split', target);
    setSearch(current, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 方案首次到达时应用默认分行
  }, [planQuery.data, bucketView, layer, serverPlan.groupMode]);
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
  const summary = selectionSummary(selection.rows);
  const otherLayerCount = selection.rows.filter((row) => row.layer !== layer).length;

  function switchLayer(next: StockLayer) {
    const params = new URLSearchParams(location.search);
    if (next === ALL_LAYER) params.delete(LAYER_PARAM);
    else params.set(LAYER_PARAM, next);
    for (const key of ['page', 'pageSize', 'sortBy', 'direction', 'batchNo', 'grade', 'pieceWeight', 'view', 'split'])
      params.delete(key);
    setSearch(params);
  }
  function switchView(next: StockView) {
    const params = new URLSearchParams(location.search);
    if (next === 'rows') params.delete('view');
    else params.set('view', next);
    params.delete('split');
    params.delete('page');
    for (const key of DERIVED_KEYS) params.delete(key);
    setSearch(params);
  }
  function applyDisplay(next: StockDisplayPrefs, plan?: StockDisplayPlanConfig) {
    const params = new URLSearchParams(location.search);
    if (next.view === 'rows') params.delete('view');
    else params.set('view', next.view);
    if (next.split) params.set('split', next.split);
    else params.delete('split');
    if (next.show.length) params.set('show', next.show.join(','));
    else params.delete('show');
    params.delete('page');
    setSearch(params);
    if (plan) {
      setTempPlan(plan);
      if (!next.split && plan.groupMode !== 'none') {
        const target = SPLIT_FROM_GROUP[plan.groupMode];
        if (target && layer === ALL_LAYER) {
          const nextParams = new URLSearchParams(params);
          nextParams.set('split', target);
          setSearch(nextParams);
        }
      }
    }
  }
  function saveDisplay(next: StockDisplayPrefs) {
    writeDisplayPrefs(identity, next);
    message.success(copy.display.saved);
  }
  function resetDisplay() {
    clearDisplayPrefs(identity);
    setTempPlan(null);
    const params = new URLSearchParams(location.search);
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
  const recheckSelection = async (): Promise<SelectedStockRow[] | null> => {
    if (!selection.rows.length) return [];
    setRechecking(true);
    try {
      const result = await recheckStockSelection(selection.rows);
      selection.applyRecheck(result);
      if (result.missingKeys.length) message.warning(copy.selection.dropped(result.missingKeys.length));
      return result.rows;
    } catch {
      message.error(copy.selection.recheckFailed);
      return null;
    } finally {
      setRechecking(false);
    }
  };
  const openImage = async (preferred?: CustomerImageRange) => {
    const rows = await recheckSelection();
    if (!rows) return;
    setImageListScope(undefined);
    setImagePreferred(preferred ?? (rows.length ? 'selected' : 'current'));
    setImageOpen(true);
  };
  const openCompare = async () => {
    const rows = await recheckSelection();
    if (!rows) return;
    if (!rows.length) {
      message.info(copy.compare.empty);
      return;
    }
    setCompareOpen(true);
  };
  const openAsOfSelection = async () => {
    const rows = await recheckSelection();
    if (!rows) return;
    const target = stockAsOfSelectionHref(rows, { params: state.params, layer });
    if (!target.href) {
      if (target.cells > SELECTION_CELLS_MAX) message.warning(copy.selection.asOfTooMany(target.cells));
      return;
    }
    if (target.ranges) {
      modal.confirm({
        title: copy.selection.asOfRangeTitle,
        content: copy.selection.asOfRangeContent,
        okText: copy.selection.asOfRangeOk,
        cancelText: copy.selection.asOfRangeCancel,
        onOk: () => navigate(target.href!),
      });
      return;
    }
    navigate(target.href);
  };
  const confirmClearSelection = () => {
    modal.confirm({
      title: copy.selection.clearConfirmTitle,
      content: copy.selection.clearConfirmContent,
      okText: copy.selection.clearConfirmOk,
      cancelText: copy.selection.clearConfirmCancel,
      okButtonProps: { danger: true },
      onOk: () => {
        selection.clear();
        message.success(copy.selection.cleared);
      },
    });
  };
  const removeCell = (ownerCode: string, warehouseCode: string, productCode: string, warehouseName: string) => {
    const keys = selection.rows
      .filter(
        (row) => row.ownerCode === ownerCode && row.warehouseCode === warehouseCode && row.productCode === productCode,
      )
      .map((row) => row.key);
    selection.removeKeys(keys);
    if (keys.length) message.success(copy.compare.removed(warehouseName));
  };
  // F-04：当页唯一结果时 Enter 加入统一已选（分组/分行视图不推断身份，不参与）。
  const uniqueResult =
    !bucketView && tableView === 'rows' && !tableSplit && items.length === 1 ? items[0] : undefined;

  const externalSelection = {
    keys: visibleSelection.map((row) => row.id),
    rows: {},
    tokens: {},
    onChange: (nextKeys: Key[]) => {
      const wanted = new Set(nextKeys.map(String));
      const remove = items.filter((row) => !wanted.has(String(row.id)) && selection.keys.has(selectionKey(row, layer)));
      const add = items.filter((row) => wanted.has(String(row.id)) && !selection.keys.has(selectionKey(row, layer)));
      if (remove.length) selection.setRowsSelected(remove, layer, false);
      if (add.length) selection.setRowsSelected(add, layer, true, selectionOrigin);
    },
  };

  return (
    <div className="stock-query-page">
      <BusinessList
        state={state}
        query={listQuery}
        selection={externalSelection}
        selectionHint={copy.selection.tableHint}
        hideEmptySelectionAlert
        disableSelection={tableView !== 'rows'}
        config={stockListConfig({
          state,
          setSelected,
          admin,
          layer,
          view: tableView,
          split: tableSplit,
          show,
          selection,
          search: searchHighlight,
          displayFields,
          displayLabels,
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
              <Button
                icon={<UnorderedListOutlined />}
                onClick={() => {
                  setListInitial(undefined);
                  setListOpen(true);
                }}
                data-testid="stock-list-search-open"
              >
                {copy.list.title}
              </Button>
              <Button onClick={() => void openImage()} loading={rechecking} data-testid="stock-customer-image-open">
                {copy.customerImage.open}
              </Button>
              <Button onClick={() => setDisplayOpen(true)} data-testid="stock-display-open">
                {copy.display.title}
              </Button>
              <Tooltip title={headerAsOf.dropped.length || headerAsOf.rangeChange ? copy.asOf.dropHint : undefined}>
                <span style={{ alignItems: 'center', display: 'inline-flex', gap: spacing[4] }}>
                  <Link
                    to={headerAsOf.href}
                    data-testid="stock-as-of-link"
                    onClick={(event) => {
                      // F-01：只看已选时复用按已选查截止（重核 + 范围变化确认），不对原筛选静默扩范围。
                      if (!onlyCells) return;
                      event.preventDefault();
                      void openAsOfSelection();
                    }}
                  >
                    <Button>查截止库存</Button>
                  </Link>
                  {(headerAsOf.dropped.length > 0 || headerAsOf.rangeChange) && (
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
            uniqueResult={uniqueResult}
            onAddUnique={(row) => selection.addRows(rowsToSelection([row], layer, selectionOrigin))}
            onOpenList={(text) => {
              setListInitial(text);
              setListOpen(true);
            }}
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
                  {view !== 'rows' && (
                    <span data-testid="stock-selection-view-disabled" style={{ color: 'inherit' }}>
                      {copy.selection.viewNoSelect}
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
            {layer === AGGREGATE_LAYER && Boolean(state.params.batchNo || state.params.grade) && (
              <Alert data-testid="stock-aggregate-batch-blocked" showIcon title={copy.view.aggregateBatchBlocked} type="warning" />
            )}
            {/* L-03：已选栏固定高度占位（空态同高），勾选/清空/批量切换不移动结果表。 */}
            <div
              data-testid="stock-selection-bar-wrap"
              data-selection-count={selection.rows.length}
              style={{
                alignItems: 'center',
                display: 'flex',
                gap: spacing[8],
                height: 34,
                minWidth: 0,
                overflowX: 'auto',
                whiteSpace: 'nowrap',
              }}
            >
              {selection.rows.length > 0 ? (
                <>
                  <span data-testid="stock-selection-bar" role="status">
                    {copy.selection.status(selection.rows.length, visibleSelection.length)}
                  </span>
                  <span data-testid="stock-selection-totals">
                    {copy.selection.totals(
                      summary.products,
                      summary.lines,
                      summary.owners,
                      summary.packages,
                      tonnes(summary.weightGrams),
                    )}
                  </span>
                  <Button
                    size="small"
                    type="primary"
                    loading={rechecking}
                    onClick={() => void openImage()}
                    data-testid="stock-selection-image"
                  >
                    {copy.customerImage.open}
                  </Button>
                  <Button size="small" loading={rechecking} onClick={() => void openCompare()} data-testid="stock-selection-compare">
                    {copy.selection.compare}
                  </Button>
                  <Button size="small" loading={rechecking} onClick={() => void openAsOfSelection()} data-testid="stock-selection-asof">
                    {copy.selection.asOf}
                  </Button>
                  <Button
                    size="small"
                    disabled={selectionCellsNow.length > SELECTION_CELLS_MAX}
                    onClick={() => setOnlySelected((current) => !current)}
                    data-testid="stock-selection-only"
                  >
                    {onlySelected ? copy.selection.backToQuery : copy.selection.onlySelected}
                  </Button>
                  <Button
                    size="small"
                    aria-label="清空选择"
                    onClick={confirmClearSelection}
                    data-testid="stock-selection-clear"
                  >
                    {copy.selection.clear}
                  </Button>
                  {visibleSelection.length !== selection.rows.length && (
                    <span style={{ color: 'inherit' }}>{copy.selection.partial}</span>
                  )}
                  {otherLayerCount > 0 && (
                    <span style={{ color: 'inherit' }} data-testid="stock-selection-other-layer">
                      {copy.selection.otherLayer(otherLayerCount)}
                    </span>
                  )}
                  {onlySelected && (
                    <span data-testid="stock-only-selected-hint" style={{ color: 'inherit' }}>
                      {copy.selection.onlySelectedHint(selectionCellsNow.length)}
                    </span>
                  )}
                  {selectionCellsNow.length > SELECTION_CELLS_MAX && (
                    <span style={{ color: 'inherit' }}>{copy.selection.onlySelectedTooMany}</span>
                  )}
                  {view !== 'rows' && (
                    <span data-testid="stock-selection-view-hint" style={{ color: 'inherit' }}>
                      {copy.selection.viewNoSelect}
                    </span>
                  )}
                </>
              ) : (
                <span
                  data-testid="stock-selection-empty"
                  style={{ color: 'inherit', overflow: 'hidden', textOverflow: 'ellipsis' }}
                >
                  {copy.selection.empty}
                </span>
              )}
            </div>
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
        tableSummary={bucketView ? undefined : stockTableSummaryFor(Boolean(tableSplit))}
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
      <StockListSearchDrawer
        open={listOpen}
        state={state}
        initialText={listInitial}
        onClose={() => setListOpen(false)}
          onAddSelected={(rows) =>
            selection.addRows(
              rows.map((row) => (!row.originFrom && selectionOrigin ? { ...row, originFrom: selectionOrigin } : row)),
            )
          }
        onPreviewImage={(scopeRows) => {
          setListOpen(false);
          setImageListScope(scopeRows);
          setImagePreferred('list');
          setImageOpen(true);
        }}
      />
      <StockCompareModal
        open={compareOpen}
        rows={selection.rows}
        displayFields={displayFields}
        displayLabels={displayLabels}
        onClose={() => setCompareOpen(false)}
        onRemoveCell={removeCell}
        onSwitchImage={() => {
          setCompareOpen(false);
          setImagePreferred('selected');
          setImageListScope(undefined);
          setImageOpen(true);
        }}
      />
      <StockCustomerImage
        open={imageOpen}
        params={state.params}
        rows={items}
        selected={selection.rows}
        currentOwners={imageOwnersQuery.data}
        currentOwnersLoading={imageOwnersQuery.isFetching}
        currentOwnersError={Boolean(imageOwnersQuery.error)}
        listScope={imageListScope}
        preferredRange={imagePreferred}
        tempPlan={tempPlan}
        onClose={() => setImageOpen(false)}
        onSwitchCompare={() => void openCompare()}
      />
      <StockDisplaySettings
        open={displayOpen}
        value={displayValue}
        splitReady={splitReady}
        previewRows={selection.rows.length ? selectedPreviewRows(selection.rows) : items.slice(0, 3)}
        onClose={() => setDisplayOpen(false)}
        onApply={applyDisplay}
        onSave={saveDisplay}
        onReset={resetDisplay}
      />
    </div>
  );
}

function selectedPreviewRows(rows: SelectedStockRow[]): WebStockQueryRow[] {
  return rows.slice(0, 3).map(
    (row) =>
      ({
        id: row.key,
        source: 'inventory',
        sourceKind: 'aggregate',
        warehouseCode: row.warehouseCode,
        warehouseName: row.warehouseName,
        ownerCode: row.ownerCode,
        ownerName: row.ownerName,
        productCode: row.productCode,
        productName: row.productName,
        productModel: row.productModel,
        externalCode: row.externalCode ?? null,
        lastMovementAt: null,
        packages: row.packages,
        weightGrams: row.weightGrams,
        onHand: { packages: row.packages, weightGrams: row.weightGrams },
        bucket: { pieces: 0, weightGrams: 0, onHand: { pieces: 0, weightGrams: 0 } },
        total: { packages: row.packages, weightGrams: row.weightGrams },
        pending: { packages: row.pendingPackages, weightGrams: row.pendingWeightGrams },
        available: { packages: row.availablePackages, weightGrams: row.availableWeightGrams },
        layers: {
          aggregate: { onHand: { packages: row.packages, weightGrams: row.weightGrams }, pending: { packages: 0, weightGrams: 0 }, available: { packages: row.packages, weightGrams: row.weightGrams } },
          bucket: { pieces: 0, weightGrams: 0, pending: { packages: 0, weightGrams: 0 }, available: { pieces: 0, weightGrams: 0 }, onHand: { pieces: 0, weightGrams: 0 } },
        },
        categoryName: row.categoryName ?? null,
        packageType: row.packageType ?? null,
        packageColor: row.packageColor ?? null,
        strapColor: row.strapColor ?? null,
        unit: row.unit ?? null,
        customFields: row.customFields,
        agingBuckets: [0, 0, 0, 0, 0],
        unagingGrams: 0,
        firstInboundAt: null,
      }) as unknown as WebStockQueryRow,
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
  search?: { text: string; field: string; exact: boolean };
  displayFields: ReadonlySet<string>;
  displayLabels: ReadonlyMap<string, string>;
  gapAction: (row: WebStockQueryRow) => void;
  onViewBucket: () => void;
  onRoughLocation: (row: WebStockQueryRow) => void;
  headerExtra: ReactNode;
}) {
  const {
    state,
    setSelected,
    admin,
    layer,
    view,
    split,
    show,
    selection,
    search,
    displayFields,
    displayLabels,
    gapAction,
    onViewBucket,
    onRoughLocation,
    headerExtra,
  } = options;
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
          onToggleSelected: (row) => selection.toggle(row, layer, selectionOriginFrom(state.params, layer)),
      isSelected: (row) => selection.keys.has(selectionKey(row, layer)),
      show,
      displayFields,
      displayLabels,
      search,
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
  const productFiltered = Boolean(state.params.productCode || state.params.product || state.params.productCodes);
  const listFiltered = Boolean(state.params.productList);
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
                searchText: '',
                searchField: '',
                searchExact: '',
                keyword: '',
                fragments: '',
                exact: '',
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

/** P19 并排核对：按货主+商品汇总全部有效已选（在库/待发/可发/分仓），逐仓移除只改已选。 */
function StockCompareModal({
  open,
  rows,
  displayFields,
  displayLabels,
  onClose,
  onRemoveCell,
  onSwitchImage,
}: {
  open: boolean;
  rows: SelectedStockRow[];
  /** P19 F-09：显示方案 viewFields（库存与并排核对共用一列）与字段标签；按方案/权限渲染附加字段。 */
  displayFields?: ReadonlySet<string>;
  displayLabels?: ReadonlyMap<string, string>;
  onClose: () => void;
  onRemoveCell: (ownerCode: string, warehouseCode: string, productCode: string, warehouseName: string) => void;
  onSwitchImage: () => void;
}) {
  const { token } = theme.useToken();
  const groups = useMemo(() => {
    const map = new Map<
      string,
      {
        key: string;
        ownerCode: string;
        ownerName: string;
        productCode: string;
        productName: string;
        productModel: string | null;
        externalCode: string | null;
        packages: number;
        weightGrams: number;
        pendingPackages: number;
        pendingWeightGrams: number;
        availablePackages: number;
        availableWeightGrams: number;
        pendingUnallocated: boolean;
        hasGap: boolean;
        warehouses: Map<string, { warehouseCode: string; warehouseName: string; rows: SelectedStockRow[] }>;
      }
    >();
    for (const row of rows) {
      const key = JSON.stringify([row.ownerCode, row.productCode]);
      const group =
        map.get(key) ??
        {
          key,
          ownerCode: row.ownerCode,
          ownerName: row.ownerName,
          productCode: row.productCode,
          productName: row.productName,
          productModel: row.productModel,
          externalCode: row.externalCode,
          packages: 0,
          weightGrams: 0,
          pendingPackages: 0,
          pendingWeightGrams: 0,
          availablePackages: 0,
          availableWeightGrams: 0,
          pendingUnallocated: true,
          hasGap: false,
          warehouses: new Map(),
        };
      group.packages += row.packages;
      group.weightGrams += row.weightGrams;
      group.pendingPackages += row.pendingPackages;
      group.pendingWeightGrams += row.pendingWeightGrams;
      group.availablePackages += row.availablePackages;
      group.availableWeightGrams += row.availableWeightGrams;
      group.pendingUnallocated = group.pendingUnallocated && row.pendingUnallocated;
      group.hasGap = group.hasGap || row.hasGap;
      const warehouseKey = JSON.stringify([row.ownerCode, row.warehouseCode, row.productCode]);
      const warehouse =
        group.warehouses.get(warehouseKey) ?? {
          warehouseCode: row.warehouseCode,
          warehouseName: row.warehouseName,
          rows: [],
        };
      warehouse.rows.push(row);
      group.warehouses.set(warehouseKey, warehouse);
      map.set(key, group);
    }
    return [...map.values()];
  }, [rows]);
  const totals = useMemo(() => selectionSummary(rows), [rows]);
  return (
    <Modal
      open={open}
      onCancel={onClose}
      width={980}
      title={`${copy.compare.title}${rows.length ? ` · ${copy.compare.lines(totals.products, totals.lines)}` : ''}`}
      footer={
        <Space wrap>
          <span style={{ color: token.colorTextSecondary }}>{copy.compare.hint}</span>
          <Button onClick={onClose}>{copy.compare.close}</Button>
          <Button type="primary" disabled={!rows.length} onClick={onSwitchImage} data-testid="stock-compare-to-image">
            {copy.compare.switchImage}
          </Button>
        </Space>
      }
      destroyOnHidden
    >
      <div data-testid="stock-compare" style={{ display: 'grid', gap: 12 }}>
        {!rows.length && <Alert type="info" showIcon title={copy.compare.empty} />}
        <span style={{ color: token.colorTextSecondary }} data-testid="stock-compare-scope">
          {copy.compare.scopeNote}
        </span>
        {groups.map((group) => (
          <div
            key={group.key}
            data-testid="stock-compare-card"
            style={{
              border: `1px solid ${token.colorBorderSecondary}`,
              borderRadius: token.borderRadiusLG,
              display: 'grid',
              gap: 8,
              padding: spacing[8],
            }}
          >
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'baseline' }}>
              <strong>{group.productName}</strong>
              {group.productModel && <span style={{ color: token.colorTextSecondary }}>{group.productModel}</span>}
              {group.externalCode && <span style={{ color: token.colorTextSecondary }}>业务编码 {group.externalCode}</span>}
              <Tag>{group.ownerName}</Tag>
              {group.packages === 0 && group.weightGrams === 0 && <Tag>{copy.compare.zero}</Tag>}
              {group.hasGap && <Tag color="error">{copy.compare.gap}</Tag>}
            </div>
            {(displayFields?.size ?? 0) > 0 && (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }} data-testid="stock-compare-fields">
                {[...(displayFields ?? [])]
                  .filter((field) => field !== 'externalCode')
                  .map((field) => {
                    const sample = group.warehouses.values().next().value?.rows[0];
                    const value = sample ? selectedFieldValue(sample, field) : null;
                    if (!value) return null;
                    return (
                      <Tag key={field} style={{ marginInlineEnd: 0 }} data-testid={`stock-compare-field-${field}`}>
                        {displayLabels?.get(field) ?? (field.startsWith('cf:') ? copy.customerImage.dynamicField : field)}：{value}
                      </Tag>
                    );
                  })}
              </div>
            )}
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16 }} data-testid="stock-compare-totals">
              <span>
                {copy.compare.inStock}：{copy.compare.quantities(group.packages, tonnes(group.weightGrams))}
              </span>
              <span>
                {copy.compare.pending}：
                {group.pendingUnallocated
                  ? copy.compare.unallocated
                  : copy.compare.quantities(group.pendingPackages, tonnes(group.pendingWeightGrams))}
              </span>
              <span>
                {copy.compare.available}：
                {group.pendingUnallocated
                  ? copy.compare.unallocated
                  : copy.compare.quantities(group.availablePackages, tonnes(group.availableWeightGrams))}
              </span>
            </div>
            <div style={{ display: 'grid', gap: 4 }} data-testid="stock-compare-warehouses">
              {[...group.warehouses.values()].map((warehouse) => {
                const warehousePackages = warehouse.rows.reduce((sum, row) => sum + row.packages, 0);
                const warehouseWeight = warehouse.rows.reduce((sum, row) => sum + row.weightGrams, 0);
                return (
                  <div key={`${warehouse.warehouseCode}-${warehouse.warehouseName}`} style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
                    <span>{warehouse.warehouseName || '未记录仓库'}</span>
                    <span style={{ color: token.colorTextSecondary }}>
                      {copy.compare.quantities(warehousePackages, tonnes(warehouseWeight))}
                    </span>
                    <Button
                      type="link"
                      size="small"
                      data-testid="stock-compare-remove-warehouse"
                      onClick={() =>
                        onRemoveCell(group.ownerCode, warehouse.warehouseCode, group.productCode, warehouse.warehouseName || '未记录仓库')
                      }
                    >
                      {copy.compare.removeWarehouse}
                    </Button>
                  </div>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </Modal>
  );
}

/** 已选行上的显示方案字段取值（仅服务端已按权限裁剪返回的值；不改库存键/数量）。 */
function selectedFieldValue(row: SelectedStockRow, field: string): string | null {
  if (field === 'externalCode') return row.externalCode ?? null;
  if (field === 'categoryCode') return row.categoryName ?? null;
  if (field === 'packageType') return row.packageType ?? null;
  if (field === 'packageColor') return row.packageColor ?? null;
  if (field === 'strapColor') return row.strapColor ?? null;
  if (field === 'unit') return row.unit ?? null;
  if (field.startsWith('cf:')) {
    const value = row.customFields?.[field.slice(3)];
    return value === null || value === undefined ? null : String(value);
  }
  return null;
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
