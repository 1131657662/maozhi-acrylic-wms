import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type Key,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
} from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { InboxOutlined, SaveOutlined, UnorderedListOutlined, WarningOutlined } from '@ant-design/icons';
import { Alert, App, Button, Modal, Popconfirm, Popover, Segmented, Space, Tag, theme, Tooltip } from 'antd';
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
import type { ColumnSettingContext } from '../../components/BusinessList/config';
import { HintTooltip } from '../../components/HintTooltip';
import { OwnerEmpty } from '../../components/owner-filter/owner-state';
import { EmptyState, Toolbar } from '../../components/ui';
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
import { useFocusReturn } from './use-focus-return';
import { MovementDrawer } from './movement-drawer';
import { RoughLocationDrawer } from './rough-location/drawer';
import type { RoughLocationTarget } from './rough-location/types';
import { StockDisplaySettings, StockQueryFilter, type StockDisplayPrefs } from './query-attributes';
import { StockColumnSettingsExtra } from './stock-column-settings';
import { isStockScopeMismatch, stockScopeSignature } from './stock-query-scope';
import { StockGapDrawer } from './query-gap';
import { StockRowDetailDrawer, type StockRowDetailTab } from './stock-row-detail-drawer';
import { rowBucketScope } from './stock-row-scope';
import { StockListSearchDrawer } from './query-list-search';
import {
  buildOnlySelectedParams,
  enterOnlySelectedLocation,
  groupSelectionForCompare,
  isOnlySelectedHistoryExit,
  isOnlySelectedReturn,
  normalizeOnlySelectedScroll,
  onlySelectedRouteKey,
  recheckStockSelection,
  restoreOnlySelectedLocation,
  rowsToSelection,
  selectionAsOfCells,
  selectionCells,
  selectionKey,
  selectionSummary,
  selectionUnknownState,
  STOCK_SELECTION_CELLS_MAX,
  useStockSelection,
  type SelectionOrigin,
  type SelectedStockRow,
  type OnlySelectedScrollPosition,
  type OnlySelectedSession,
} from './query-selection';
import { stockDisplayPlanQuery, stockListQuery } from './keys';
import { request } from '../../api/client';
import { stockAsOfHrefFromParams, type StockLayer } from './as-of-href';
import '../../styles/p20-visual.css';

const copy = stockPageCopy;

const LAYER_PARAM = 'layer';
const ALL_LAYER = 'all';
const AGGREGATE_LAYER = 'aggregate';
const BUCKET_LAYER = 'bucket';
const EMPTY_STOCK_LIST = { items: [] as WebStockQueryRow[], total: 0, page: 1, pageSize: 50 };
const AGGREGATE_SORT_FIELDS = ['warehouseCode', 'productCode', 'productName', 'packages', 'weightGrams'];
const SELECTION_CELLS_MAX = STOCK_SELECTION_CELLS_MAX;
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

const ONLY_SELECTED_STORAGE_PREFIX = 'b6b-stock-only-selected:v1:';

function onlySelectedStorageKey(identity: string): string {
  return `${ONLY_SELECTED_STORAGE_PREFIX}${identity}`;
}

function historyEntryIndex(): number | null {
  const idx = (window.history.state as { idx?: unknown } | null)?.idx;
  return typeof idx === 'number' && Number.isFinite(idx) ? idx : null;
}

function readOnlySelectedSession(identity: string): OnlySelectedSession | null {
  try {
    const raw = window.sessionStorage.getItem(onlySelectedStorageKey(identity));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<OnlySelectedSession>;
    if (
      typeof parsed.snapshot !== 'string' ||
      typeof parsed.routeKey !== 'string' ||
      typeof parsed.pathname !== 'string' ||
      !parsed.scroll ||
      typeof parsed.scroll !== 'object'
    )
      return null;
    return {
      snapshot: parsed.snapshot,
      routeKey: parsed.routeKey,
      pathname: parsed.pathname,
      ...(typeof parsed.baseIdx === 'number' && Number.isFinite(parsed.baseIdx)
        ? { baseIdx: parsed.baseIdx }
        : {}),
      scroll: normalizeOnlySelectedScroll(parsed.scroll),
    };
  } catch {
    return null;
  }
}

function writeOnlySelectedSession(identity: string, session: OnlySelectedSession): void {
  try {
    window.sessionStorage.setItem(onlySelectedStorageKey(identity), JSON.stringify(session));
  } catch {
    // 会话存储不可用时仍保留内存快照，不阻断只读视图。
  }
}

function clearOnlySelectedSession(identity: string): void {
  try {
    window.sessionStorage.removeItem(onlySelectedStorageKey(identity));
  } catch {
    // 同 writeOnlySelectedSession。
  }
}

/** S07/F-04：页面（窗口）与结果表体内部滚动位置。 */
function captureOnlySelectedScroll(): OnlySelectedScrollPosition {
  const node =
    typeof document === 'undefined'
      ? null
      : document.querySelector<HTMLElement>('[data-testid="stock-table-shell"] .ant-table-body');
  const windowY = typeof window === 'undefined' ? 0 : window.scrollY || window.pageYOffset || 0;
  return normalizeOnlySelectedScroll({ windowY, tableTop: node?.scrollTop ?? 0 });
}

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

export { stockAsOfHref } from './as-of-href';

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
  // as-of 只接受 [owner, warehouse, product] 三元组；精确层/桶身份按整款全部层处理并写 from 标记。
  const cells = selectionAsOfCells(rows);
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
  // R1/F11：用列表请求同一份生效参数（URL 显式条件 / 用户默认视图 / 页面默认）生成截止入口。
  const asOfLink = stockAsOfHrefFromParams(state.params, layer);
  const selection = useStockSelection(identity);
  const [onlySelected, setOnlySelected] = useState(false);
  const [rechecking, setRechecking] = useState(false);
  /** S07：进入「只看已选」前的原查询快照；退出时原子恢复（条件/页/排序）。 */
  const onlySnapshotRef = useRef<string | null>(null);
  /** S07/F-04：进入只看已选前的滚动位置与历史条目标记（浏览器返回时退出并恢复）。 */
  const onlyScrollRef = useRef<OnlySelectedScrollPosition>({ windowY: 0, tableTop: 0 });
  /** R2-F-01：进入只看已选前的 history.state.idx；浏览器返回到 <= 该索引的条目即退出只读。 */
  const onlyHistoryBaseIdxRef = useRef<number | null>(null);
  const scrollRestoreTimersRef = useRef<ReturnType<typeof setTimeout>[]>([]);
  const selectionCellsNow = useMemo(() => selectionCells(selection.rows), [selection.rows]);
  const onlyCells =
    onlySelected && selectionCellsNow.length > 0 && selectionCellsNow.length <= SELECTION_CELLS_MAX
      ? JSON.stringify(selectionCellsNow)
      : undefined;
  /** S05：只看已选全部失效/为空/超限时阻断，不回退到当前筛选。 */
  const onlyBlocked = onlySelected && !onlyCells;
  // T36：筛选级批号/等级/桶/单层来源（行本身不带这些字段）随选择保留，供按已选查截止写 from。
  const selectionOrigin = selectionOriginFrom(state.params, layer);
  // F-01：「只看已选」只读视图下，页头查截止必须携带当前已选 cells（范围变化仍先确认），不得回退原筛选。
  const onlySelectedAsOf = onlySelected
    ? stockAsOfSelectionHref(selection.rows, { params: state.params, layer })
    : null;
  const headerAsOf = onlySelected
    ? {
        href: onlySelectedAsOf?.href ?? '#',
        dropped: onlySelectedAsOf?.href ? asOfLink.dropped : [],
        rangeChange: onlySelectedAsOf?.href ? onlySelectedAsOf.ranges : false,
      }
    : asOfLink;
  // S07/N10：只看已选保留原 split 与精确身份；分页/排序真实使用当前 URL 条件，不再固定 page=1/warehouseCode。
  const onlyParams = onlySelected
    ? (buildOnlySelectedParams(selection.rows, {
        page: state.params.page,
        pageSize: state.params.pageSize,
        sortBy: state.params.sortBy,
        direction: state.params.direction,
        split,
      }) as ListParams | null)
    : null;
  // 「只看已选」是只读视图：按精确 cells 展示全部已选行（不受当前搜索/筛选影响），返回原查询即恢复。
  const stockParams = onlyParams ?? stockQueryParams(state.params, layer, view, split);
  const tableView = onlySelected ? 'rows' : view;
  const tableSplit = split;
  const stockList = useQuery({
    ...stockListQuery(stockParams),
    placeholderData: keepPreviousData,
    enabled: !bucketView && !onlyBlocked,
  });
  // P25 §3.7：筛选范围签名排除 page/pageSize/sortBy/direction；范围变化时不得把上一轮数据当作新结果。
  const stockScopeKey = useMemo(() => stockScopeSignature(stockParams), [stockParams]);
  const displayedScopeRef = useRef<string | null>(null);
  useEffect(() => {
    if (!bucketView && !onlyBlocked && stockList.data && !stockList.isPlaceholderData) {
      displayedScopeRef.current = stockScopeKey;
    }
  }, [bucketView, onlyBlocked, stockList.data, stockList.isPlaceholderData, stockScopeKey]);
  const scopeChanged =
    !bucketView && isStockScopeMismatch(displayedScopeRef.current, stockScopeKey, stockList.isPlaceholderData ?? false);
  // S05/P25：只看已选阻断、查询失败或筛选范围已变时，不沿用上一次查询缓存展示旧 summary/行/表底。
  const stockData = onlyBlocked || Boolean(stockList.error) || scopeChanged ? undefined : stockList.data;
  const items = useMemo(() => stockData?.items ?? [], [stockData]);
  useEffect(() => {
    if (!bucketView) selection.refresh(items, layer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 只在当前页数据变化时同步已选行快照
  }, [items, layer, bucketView]);
  // S07/R2-F-01：浏览器返回到进入前历史条目（idx <= 进入前基准）时退出只看已选并恢复滚动；
  // 视图内分页/排序产生的条目 idx 更大，返回时留在视图内不误退出。不改写 history.state。
  useEffect(() => {
    if (!onlySelected) return;
    const onPopState = () => {
      if (!isOnlySelectedHistoryExit(onlyHistoryBaseIdxRef.current, historyEntryIndex())) return;
      const scroll = onlyScrollRef.current;
      onlySnapshotRef.current = null;
      onlyHistoryBaseIdxRef.current = null;
      clearOnlySelectedSession(identity);
      setOnlySelected(false);
      scheduleScrollRestore(scroll);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 事件处理器只依赖当前监听周期内的身份
  }, [onlySelected, identity]);
  // S07/F-04：从详情/截止/流水返回同一查询范围时恢复只看已选只读视图与原滚动位置。
  useEffect(() => {
    if (onlySelected) return;
    const session = readOnlySelectedSession(identity);
    if (!session) return;
    if (!selection.rows.length) {
      clearOnlySelectedSession(identity);
      return;
    }
    if (!isOnlySelectedReturn(session, location.pathname, location.search)) return;
    onlySnapshotRef.current = session.snapshot;
    onlyScrollRef.current = normalizeOnlySelectedScroll(session.scroll);
    const currentIdx = historyEntryIndex();
    onlyHistoryBaseIdxRef.current =
      typeof session.baseIdx === 'number'
        ? session.baseIdx
        : currentIdx === null
          ? null
          : Math.max(0, currentIdx - 1);
    setOnlySelected(true);
    scheduleScrollRestore(onlyScrollRef.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 仅在路由回到同一范围且存在已选时恢复
  }, [identity, location.pathname, location.search, onlySelected, selection.rows.length]);
  useEffect(
    () => () => {
      clearScrollRestoreTimers();
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 卸载时清理滚动恢复定时器
    [],
  );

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
  // P25 §3.4：view=rows 的行级「库存明细」抽屉（核对→分仓核对；更多/展开→件重明细）。
  const [rowDetail, setRowDetail] = useState<{ row: WebStockQueryRow; tab: StockRowDetailTab } | null>(null);
  const rowDetailFocus = useFocusReturn<HTMLElement>();
  const [listOpen, setListOpen] = useState(false);
  const [listInitial, setListInitial] = useState<string | undefined>();
  const [imageOpen, setImageOpen] = useState(false);
  const [imagePreferred, setImagePreferred] = useState<CustomerImageRange | undefined>();
  const [imageListScope, setImageListScope] = useState<CustomerImageListScope | undefined>();
  const imageFocus = useFocusReturn<HTMLElement>();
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
  const clearSelectionButton = useRef<HTMLButtonElement | null>(null);
  const displayTriggerRef = useRef<HTMLButtonElement | null>(null);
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
    watermark: stockData?.watermark,
    refreshedAt: stockList.dataUpdatedAt,
    rows: stockData?.items.map((row) => row.id),
  });
  const expandable = useStockPeek({
    rows: items,
    scope,
    disabled:
      bucketView ||
      onlySelected ||
      onlyBlocked ||
      view !== 'rows' ||
      // P25-11（T6 R-01）：分行行不可展开——/stock/peek 按 (仓, 商品) 对提交，分行多行重复会 422；
      // 分行行仍通过「核对」/「更多 → 查看件重明细」打开行级抽屉。
      Boolean(split) ||
      scopeChanged ||
      (stockList.isPlaceholderData ?? false),
    open: setJournalRow,
    showLayers: layer === ALL_LAYER,
    // 分行行不可展开（下方 disabled），这里再守一层：任何 split 上下文都不产生聚合层粗位置目标。
    onRoughLocation: (target) => {
      if (split) return;
      setRoughTarget(target);
    },
    onViewBuckets: (row, trigger) => openRowDetail(row as WebStockQueryRow, 'buckets', trigger),
    canViewBuckets: (row) => rowBucketScope(row as WebStockQueryRow, split) !== null,
  });
  const listQuery =
    bucketView || onlyBlocked
      ? {
          data: EMPTY_STOCK_LIST,
          error: null,
          isPending: false,
          isFetching: false,
          isPlaceholderData: false,
          refetch: () => undefined,
        }
      : {
          data: stockData,
          error: stockList.error ?? null,
          // 范围切换期间没有可展示的新数据：进入表体加载占位，不显示旧行/旧合计。
          isPending: stockList.isPending || (!stockData && !stockList.error),
          isFetching: stockList.isFetching,
          isPlaceholderData: stockData ? Boolean(stockList.isPlaceholderData) : false,
          refetch: () => stockList.refetch(),
        };
  const summaryLoading = !bucketView && !onlyBlocked && !stockList.error && !stockData;
  const visibleSelection = items.filter((row) => selection.keys.has(selectionKey(row, layer)));
  const summary = selectionSummary(selection.rows);
  const unknownState = selectionUnknownState(selection.rows);
  const otherLayerCount = selection.rows.filter((row) => row.layer !== layer).length;
  function clearScrollRestoreTimers() {
    for (const timer of scrollRestoreTimersRef.current) clearTimeout(timer);
    scrollRestoreTimersRef.current = [];
  }
  /** 恢复窗口与结果表体滚动位置；数据异步重渲染期间分次重试，直到表体/页面高度就绪。 */
  function scheduleScrollRestore(position: OnlySelectedScrollPosition) {
    clearScrollRestoreTimers();
    if (typeof window === 'undefined') return;
    const target = normalizeOnlySelectedScroll(position);
    const apply = () => {
      try {
        window.scrollTo({ top: target.windowY, left: window.scrollX, behavior: 'auto' });
        const node = document.querySelector<HTMLElement>(
          '[data-testid="stock-table-shell"] .ant-table-body',
        );
        if (node) node.scrollTop = target.tableTop;
      } catch {
        // 浏览器不支持或容器尚未挂载时由后续重试补齐。
      }
    };
    apply();
    for (const delay of [60, 180, 360, 700]) {
      scrollRestoreTimersRef.current.push(setTimeout(apply, delay));
    }
  }
  function enterOnlySelected() {
    if (bucketView || selectionCellsNow.length === 0 || selectionCellsNow.length > SELECTION_CELLS_MAX) return;
    clearScrollRestoreTimers();
    const scroll = captureOnlySelectedScroll();
    const { snapshot, next } = enterOnlySelectedLocation(location.search);
    const baseIdx = historyEntryIndex() ?? 0;
    onlySnapshotRef.current = snapshot;
    onlyScrollRef.current = scroll;
    onlyHistoryBaseIdxRef.current = baseIdx;
    writeOnlySelectedSession(identity, {
      snapshot,
      routeKey: onlySelectedRouteKey(snapshot),
      pathname: location.pathname,
      baseIdx,
      scroll,
    });
    setOnlySelected(true);
    // F-04：push 一条历史条目，浏览器返回到进入前条目时退出只读视图并恢复滚动。
    setSearch(new URLSearchParams(next));
  }
  function exitOnlySelected() {
    if (!onlySelected) return;
    const snapshot = restoreOnlySelectedLocation(onlySnapshotRef.current);
    const scroll = onlyScrollRef.current;
    onlySnapshotRef.current = null;
    onlyHistoryBaseIdxRef.current = null;
    clearOnlySelectedSession(identity);
    setOnlySelected(false);
    setSearch(new URLSearchParams(snapshot), { replace: true });
    scheduleScrollRestore(scroll);
  }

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
  function openRowDetail(row: WebStockQueryRow, tab: StockRowDetailTab, trigger?: HTMLElement | null) {
    if (trigger) rowDetailFocus.remember(trigger);
    else rowDetailFocus.rememberActive();
    setRowDetail({ row, tab });
  }
  function closeRowDetail() {
    setRowDetail(null);
    rowDetailFocus.returnFocus();
  }
  const gapAction = (row: WebStockQueryRow, trigger?: HTMLElement | null) => {
    if (view === 'by-warehouse') {
      state.change({ view: '', split: '', warehouseCodes: row.warehouseCode, owner: row.ownerCode, planGap: '1', page: '1' });
      return;
    }
    if (view === 'rows') {
      openRowDetail(row, 'gap', trigger);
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
  const recheckSelection = async (
    sourceRows: SelectedStockRow[] = selection.rows,
  ): Promise<{ rows: SelectedStockRow[]; ok: boolean } | null> => {
    if (!sourceRows.length) return { rows: [], ok: true };
    setRechecking(true);
    try {
      const result = await recheckStockSelection(sourceRows);
      if (sourceRows === selection.rows) selection.applyRecheck(result);
      // S04：取不全阻断，不剔除任何已选行（不误判失效）。
      if (result.incomplete) {
        message.error(copy.selection.incomplete);
        return { rows: sourceRows, ok: false };
      }
      // N07/S05：筛选外/不可见与失效分示，均阻断本次操作并提示重新选择/核对。
      if (result.outOfScopeKeys.length) {
        message.warning(copy.selection.outOfScope(result.outOfScopeKeys.length));
        return { rows: result.rows, ok: false };
      }
      if (result.missingKeys.length) {
        message.warning(copy.selection.missing(result.missingKeys.length));
        return { rows: result.rows, ok: false };
      }
      return { rows: result.rows, ok: true };
    } catch {
      message.error(copy.selection.recheckFailed);
      return null;
    } finally {
      setRechecking(false);
    }
  };
  const openImage = async (preferred?: CustomerImageRange) => {
    if (onlySelected && !selection.rows.length) {
      message.warning(copy.selection.onlySelectedBlocked);
      return;
    }
    imageFocus.rememberActive();
    const outcome = await recheckSelection();
    if (!outcome?.ok) return;
    setImageListScope(undefined);
    setImagePreferred(preferred ?? (outcome.rows.length ? 'selected' : 'current'));
    setImageOpen(true);
  };
  const openCompare = async () => {
    const outcome = await recheckSelection();
    if (!outcome?.ok) return;
    if (!outcome.rows.length) {
      message.info(copy.compare.empty);
      return;
    }
    setCompareOpen(true);
  };
  const openAsOfSelection = async () => {
    const outcome = await recheckSelection();
    if (!outcome?.ok) return;
    const target = stockAsOfSelectionHref(outcome.rows, { params: state.params, layer });
    if (!target.href) {
      if (target.cells > SELECTION_CELLS_MAX) message.warning(copy.selection.asOfTooMany(target.cells));
      else message.warning(copy.selection.asOfEmpty);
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
    !bucketView && !onlySelected && tableView === 'rows' && !tableSplit && items.length === 1
      ? items[0]
      : undefined;

  const externalSelection = {
    keys: visibleSelection.map((row) => row.id),
    rows: {},
    tokens: {},
    onChange: (nextKeys: Key[]) => {
      if (onlySelected) return;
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
        disableSelection={tableView !== 'rows' || onlySelected}
        config={stockListConfig({
          state,
          setSelected,
          admin,
          layer,
          view: tableView,
          split: tableSplit,
          show,
          selection,
          readOnly: onlySelected,
          search: searchHighlight,
          displayFields,
          displayLabels,
          gapAction,
          onViewBucket: (row, trigger) => openRowDetail(row, 'buckets', trigger),
          onRoughLocation: (row) => {
            // P25-11（T6 R-02）：任何 split 行都不可打开按聚合层执行的粗位置目标（避免写错层）。
            if (split) return;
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
            });
          },
          headerExtra: (
            <>
              {!onlySelected && (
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
              )}
              <Button onClick={() => void openImage()} loading={rechecking} data-testid="stock-customer-image-open">
                {copy.customerImage.open}
              </Button>
              {!onlySelected && (
                <Button ref={displayTriggerRef} onClick={() => setDisplayOpen(true)} data-testid="stock-display-open">
                  {copy.display.title}
                </Button>
              )}
              <HintTooltip
                title={headerAsOf.dropped.length || headerAsOf.rangeChange ? copy.asOf.dropHint : undefined}
                focusable={Boolean(headerAsOf.dropped.length || headerAsOf.rangeChange)}
                wrapperLabel={copy.asOf.dropHint}
              >
                <span style={{ alignItems: 'center', display: 'inline-flex', gap: spacing[4] }}>
                  <Link
                    to={headerAsOf.href}
                    data-testid="stock-as-of-link"
                    onClick={(event) => {
                      // F-01：只看已选时复用按已选查截止（重核 + 范围变化确认），不对原筛选静默扩范围。
                      if (!onlySelected) return;
                      event.preventDefault();
                      if (!onlySelectedAsOf?.href) {
                        message.warning(copy.selection.asOfEmpty);
                        return;
                      }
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
              </HintTooltip>
            </>
          ),
          // P25 §3.8.2：「查看全部流水」移出视图切换组，放到结果工具栏（刷新/导出/列设置附近）。
          resultToolbarExtra: (
            <Link to={stockLedgerHref()} data-testid="stock-all-movements">
              {copy.viewAll}
            </Link>
          ),
          // P25 §3.2：「应用推荐核对布局」入口在现有列设置面板附加动作中。
          columnSettingExtra: ({ columns, defaultViewName }) => (
            <StockColumnSettingsExtra columns={columns} defaultViewName={defaultViewName} />
          ),
        })}
        filters={(views) =>
          onlySelected ? (
            <Alert
              data-testid="stock-only-selected-readonly"
              showIcon
              type="info"
              title={copy.selection.readonlyNote}
            />
          ) : (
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
          )
        }
        beforeResults={
          <>
            {!onlySelected && (
              <StockQueryChips state={state} facets={stockData?.warehouseFacets ?? []} />
            )}
            {!bucketView && !onlySelected && (
              <StockWarehouseBar
                facets={stockData?.warehouseFacets ?? []}
                params={state.params}
                change={state.change}
              />
            )}
            <Toolbar wrap>
              {/* P25 §3.8：库存层切换 + 视图切换自成一组；流水跳转移入结果工具栏（导出/刷新/列设置附近）。 */}
              <div
                role="group"
                aria-label="库存层与视图切换"
                data-testid="stock-layer-view-group"
                style={{ alignItems: 'center', display: 'inline-flex', flexWrap: 'wrap', gap: spacing[8], minWidth: 0 }}
              >
                <Segmented
                  aria-label={bucketCopy.layerLabel}
                  value={layer}
                  disabled={onlySelected}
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
                      value={tableView}
                      disabled={onlySelected}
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
                  </>
                )}
              </div>
              {!bucketView && (
                <div
                  role="group"
                  aria-label="当前筛选合计"
                  data-testid="stock-summary-group"
                  style={{ alignItems: 'center', display: 'inline-flex', minWidth: 0 }}
                >
                  {summaryLoading ? (
                    <span
                      role="status"
                      data-testid="stock-summary-loading"
                      style={{ color: token.colorTextSecondary }}
                    >
                      {copy.summaryLoading}
                    </span>
                  ) : (
                    <StockDensitySummary
                      summary={stockData?.summary}
                      total={stockData?.total ?? 0}
                      subtotal={stockData?.subtotal}
                      bucketSubtotal={stockData?.bucketSubtotal}
                      split={Boolean(split)}
                    />
                  )}
                </div>
              )}
            </Toolbar>
            {split && (
              <Alert data-testid="stock-split-export-note" showIcon title={copy.split.exportHint} type="info" />
            )}
            {layer === AGGREGATE_LAYER && Boolean(state.params.batchNo || state.params.grade) && (
              <Alert data-testid="stock-aggregate-batch-blocked" showIcon title={copy.view.aggregateBatchBlocked} type="warning" />
            )}
            {onlySelected && onlyBlocked && (
              <Alert
                data-testid="stock-only-selected-blocked"
                type="warning"
                showIcon
                title={copy.selection.onlySelectedBlocked}
                action={
                  <Button size="small" onClick={exitOnlySelected} data-testid="stock-only-selected-blocked-exit">
                    {copy.selection.reselect}
                  </Button>
                }
              />
            )}
            {onlySelected &&
              stockData?.selection &&
              (stockData.selection.missing.length > 0 || stockData.selection.outOfScope.length > 0) && (
                <Alert
                  data-testid="stock-only-selection-classification"
                  type="warning"
                  showIcon
                  title={
                    stockData.selection.missing.length > 0
                      ? copy.selection.resultMissing(stockData.selection.missing.length)
                      : copy.selection.resultOutOfScope(stockData.selection.outOfScope.length)
                  }
                  description={
                    stockData.selection.missing.length > 0 && stockData.selection.outOfScope.length > 0
                      ? copy.selection.resultOutOfScope(stockData.selection.outOfScope.length)
                      : undefined
                  }
                />
              )}
            {/* L-03：已选栏固定高度占位（空态同高），勾选/清空/批量切换不移动结果表。 */}
            <div
              data-testid="stock-selection-bar-wrap"
              data-selection-count={selection.rows.length}
              style={{
                alignItems: 'center',
                display: 'flex',
                gap: spacing[8],
                height: 28,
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
                  {/* 04：只看已选/返回原查询与清空选择优先露出在 1280/1440，固定高度栏不隐藏必要操作。 */}
                  <Button
                    size="small"
                    disabled={
                      !onlySelected &&
                      (bucketView ||
                        selectionCellsNow.length === 0 ||
                        selectionCellsNow.length > SELECTION_CELLS_MAX)
                    }
                    onClick={() => (onlySelected ? exitOnlySelected() : enterOnlySelected())}
                    data-testid="stock-selection-only"
                  >
                    {onlySelected ? copy.selection.backToQuery : copy.selection.onlySelected}
                  </Button>
                  <Popconfirm
                    title={copy.selection.clearConfirmTitle}
                    description={copy.selection.clearConfirmContent}
                    okText={copy.selection.clearConfirmOk}
                    cancelText={copy.selection.clearConfirmCancel}
                    okButtonProps={{ danger: true }}
                    onOpenChange={(next) => {
                      // 轻确认关闭（取消/Esc）后焦点回到「清空已选」触发按钮；确认清空后按钮已卸载则自然回落。
                      if (!next) requestAnimationFrame(() => clearSelectionButton.current?.focus({ preventScroll: true }));
                    }}
                    onConfirm={() => {
                      selection.clear();
                      if (onlySelected) exitOnlySelected();
                      message.success(copy.selection.cleared);
                    }}
                  >
                    <Button
                      ref={clearSelectionButton}
                      size="small"
                      aria-label="清空选择"
                      data-testid="stock-selection-clear"
                    >
                      {copy.selection.clear}
                    </Button>
                  </Popconfirm>
                  {(unknownState.pendingUnknown || unknownState.availableUnknown) && (
                    <span data-testid="stock-selection-unknown" style={{ color: 'inherit' }}>
                      {copy.selection.unknownNote}
                    </span>
                  )}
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
                  {tableView !== 'rows' && (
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
                subtotal={stockData?.subtotal}
                bucketSubtotal={stockData?.bucketSubtotal}
                summary={stockData?.summary}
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
      {rowDetail && (
        <StockRowDetailDrawer
          row={rowDetail.row}
          initialTab={rowDetail.tab}
          split={split}
          params={state.params}
          onClose={closeRowDetail}
          onApply={(patch) => {
            closeRowDetail();
            state.change(patch);
          }}
        />
      )}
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
          void (async () => {
            // N09：清单出图前同样走精确重核；失效/取不全失效阻断，不静默带出。
            const outcome = await recheckSelection(scopeRows.rows);
            if (!outcome?.ok) return;
            setListOpen(false);
            setImageListScope({ rows: outcome.rows, excludedCount: scopeRows.excludedCount });
            setImagePreferred('list');
            imageFocus.rememberActive();
            setImageOpen(true);
          })();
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
          void openImage();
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
        onClose={() => {
          setImageOpen(false);
          imageFocus.returnFocus();
        }}
        onSwitchCompare={() => {
          setImageOpen(false);
          void openCompare();
        }}
      />
      <StockDisplaySettings
        open={displayOpen}
        value={displayValue}
        splitReady={splitReady}
        previewRows={selection.rows.length ? selectedPreviewRows(selection.rows) : items.slice(0, 3)}
        onClose={() => setDisplayOpen(false)}
        returnFocusRef={displayTriggerRef}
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
        pendingUnknown: row.pendingUnknown || undefined,
        availableUnknown: row.availableUnknown || undefined,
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
  /** S08：只看已选等只读视图——隐藏/禁用调整、粗位置与勾选等写入口（服务端权限不变）。 */
  readOnly?: boolean;
  search?: { text: string; field: string; exact: boolean };
  displayFields: ReadonlySet<string>;
  displayLabels: ReadonlyMap<string, string>;
  gapAction: (row: WebStockQueryRow, trigger?: HTMLElement | null) => void;
  onViewBucket: (row: WebStockQueryRow, trigger?: HTMLElement | null) => void;
  onRoughLocation: (row: WebStockQueryRow) => void;
  headerExtra: ReactNode;
  resultToolbarExtra: ReactNode;
  columnSettingExtra: (context: ColumnSettingContext<WebStockQueryRow>) => ReactNode;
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
    readOnly = false,
    search,
    displayFields,
    displayLabels,
    gapAction,
    onViewBucket,
    onRoughLocation,
    headerExtra,
    resultToolbarExtra,
    columnSettingExtra,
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
      canAdjust: admin && !readOnly,
      onAdjust: setSelected,
      onViewBucket: !readOnly && view === 'rows' && layer === 'all' ? onViewBucket : undefined,
      onRoughLocation: readOnly ? undefined : onRoughLocation,
      onGap: readOnly ? undefined : gapAction,
      onToggleSelected: readOnly
        ? undefined
        : (row) => selection.toggle(row, layer, selectionOriginFrom(state.params, layer)),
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
    resultToolbarExtra,
    columnSettingExtra,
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
const VIEW_POPOVER_FOCUSABLE =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [role="combobox"], [tabindex]:not([tabindex="-1"])';

function viewPopoverFocusables(panel: HTMLElement | null): HTMLElement[] {
  if (!panel) return [];
  return Array.from(panel.querySelectorAll<HTMLElement>(VIEW_POPOVER_FOCUSABLE)).filter(
    (node) => node.getClientRects().length > 0 && !node.closest('[aria-hidden="true"]'),
  );
}

function CompactViews({ views, state }: { views: Parameters<typeof ListViewToolbar>[0]['model']; state: ListState }) {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const frame = requestAnimationFrame(() => {
      viewPopoverFocusables(panelRef.current)[0]?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(frame);
  }, [open]);
  // F03-02：保存视图弹层焦点陷阱——焦点不在弹层内（背景/触发按钮）时按 Tab 也拉回弹层，避免背景可 Tab。
  useEffect(() => {
    if (!open) return;
    const onDocumentKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Tab') return;
      const panel = panelRef.current;
      if (!panel) return;
      const active = document.activeElement as HTMLElement | null;
      // 弹层内的 Tab 循环由面板自身处理；嵌套弹窗（重命名/删除确认）打开时交由其焦点管理。
      if (active && panel.contains(active)) return;
      // T12-F-02：antd 关闭后的 Modal 可能保留隐藏的 .ant-modal-wrap（display:none，仍在 DOM 前部）；
      // 必须检查全部 wrap 是否存在可见者，而不能只看第一个。
      if (
        Array.from(document.querySelectorAll('.ant-modal-wrap')).some(
          (node) => node.getClientRects().length > 0,
        )
      )
        return;
      const items = viewPopoverFocusables(panel);
      if (!items.length) return;
      event.preventDefault();
      (event.shiftKey ? items[items.length - 1] : items[0])?.focus({ preventScroll: true });
    };
    document.addEventListener('keydown', onDocumentKeyDown, true);
    return () => document.removeEventListener('keydown', onDocumentKeyDown, true);
  }, [open]);
  const returnFocus = () => requestAnimationFrame(() => triggerRef.current?.focus({ preventScroll: true }));
  const onPanelKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape') {
      // 嵌套的重命名/删除确认弹窗打开时，Esc 交由弹窗处理，不连带关闭视图弹层。
      if (event.target instanceof Element && event.target.closest('.ant-modal')) return;
      event.stopPropagation();
      setOpen(false);
      returnFocus();
      return;
    }
    if (event.key !== 'Tab') return;
    if (event.target instanceof Element && event.target.closest('.ant-modal')) return;
    const items = viewPopoverFocusables(panelRef.current);
    if (!items.length) {
      event.preventDefault();
      return;
    }
    const active = document.activeElement as HTMLElement | null;
    const index = active ? items.indexOf(active) : -1;
    if (event.shiftKey) {
      if (index <= 0) {
        event.preventDefault();
        items[items.length - 1]?.focus({ preventScroll: true });
      }
    } else if (index === -1 || index === items.length - 1) {
      event.preventDefault();
      items[0]?.focus({ preventScroll: true });
    }
  };
  return (
    <Popover
      trigger="click"
      placement="bottomRight"
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) returnFocus();
      }}
      content={
        <div
          ref={panelRef}
          role="dialog"
          aria-modal="true"
          aria-label="保存视图"
          tabIndex={-1}
          onKeyDown={onPanelKeyDown}
          style={{ maxWidth: 880, paddingBlock: spacing[4] }}
          data-testid="stock-views-popover"
        >
          <ListViewToolbar model={views} state={state} design />
        </div>
      }
    >
      {/* Popover 需要单一触发子元素；Tooltip 只挂在按钮上，保留按钮 ref/键盘焦点与可访问名。 */}
      <span style={{ display: 'inline-flex' }}>
        <Tooltip title="保存视图" trigger={['hover', 'focus']}>
          <Button
            ref={triggerRef}
            size="small"
            icon={<SaveOutlined />}
            aria-label="保存视图"
            aria-haspopup="dialog"
            aria-expanded={open}
            data-testid="stock-views-open"
            onKeyDown={(event) => {
              if (!open || event.key !== 'Tab') return;
              const items = viewPopoverFocusables(panelRef.current);
              if (!items.length) return;
              event.preventDefault();
              (event.shiftKey ? items[items.length - 1] : items[0])?.focus({ preventScroll: true });
            }}
          />
        </Tooltip>
      </span>
    </Popover>
  );
}

function StockDensitySummary({
  summary,
  total,
  subtotal,
  bucketSubtotal,
  split,
}: {
  summary?: WebStockQuerySummary;
  total: number;
  subtotal?: { packages: number; weightGrams: number };
  bucketSubtotal?: { packages: number; weightGrams: number };
  split: boolean;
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
      <strong data-testid="stock-filter-total" style={{ whiteSpace: 'nowrap' }}>
        {copy.filterTotal(total)}
      </strong>
      <SummaryText label="在库" value={`${tonnes(summary.onHand.weightGrams)} 吨 · ${summary.onHand.packages} 包`} />
      <SummaryText
        label="待发"
        value={
          summary.pendingUnknown
            ? copy.unknown
            : `${tonnes(summary.pending.weightGrams)} 吨 · ${summary.pending.packages} 包`
        }
      />
      <SummaryText
        label="可发"
        value={
          summary.availableUnknown
            ? copy.unknown
            : `${tonnes(summary.available.weightGrams)} 吨 · ${summary.available.packages} 包`
        }
        color={summary.available.packages < 0 || summary.available.weightGrams < 0 ? token.colorError : undefined}
      />
      <SummaryText
        label="计划缺口"
        value={`${summary.gapRows} 行${
          summary.gap.packages || summary.gap.weightGrams
            ? ` · ${tonnes(summary.gap.weightGrams)} 吨 / ${summary.gap.packages} 包`
            : ''
        }`}
        color={gapTone}
      />
      <Tooltip
        trigger={['hover', 'focus']}
        title={
          <div style={{ display: 'grid', gap: 4 }}>
            <span>
              按包数和吨数登记 {tonnes(subtotal?.weightGrams ?? 0)} 吨 / {subtotal?.packages ?? 0} 包
            </span>
            <span>
              按件重登记 {tonnes(bucket.weightGrams)} 吨 / {bucket.packages} 件
            </span>
            <span>两种计量方式的已入账库存合计，1 件按 1 包计。</span>
            <span>{split ? copy.split.hint : bucketCopy.mergedHint}</span>
            <span>本栏为当前筛选合计（覆盖当前筛选的全部结果，不受分页影响）；表底“当前页合计”只累加本页返回行，不重算可发。</span>
            <span>{copy.statScope}</span>
            {/* P25 T19：覆盖数移入同一只读说明，主摘要行稳定单行；值仍完整可读（悬停/聚焦「统计方式」）。 */}
            <span data-testid="stock-summary-coverage">
              {copy.coverage(summary.ownerCount, summary.warehouseCount, summary.productCount)}
            </span>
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
      </Tooltip>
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
  const groups = useMemo(() => groupSelectionForCompare(rows), [rows]);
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
      <div data-testid="stock-compare" style={{ display: 'grid', gap: spacing[8] }}>
        {!rows.length && <Alert type="info" showIcon title={copy.compare.empty} />}
        <span style={{ color: token.colorTextSecondary }} data-testid="stock-compare-scope">
          {copy.compare.scopeNote}
        </span>
        <div
          data-testid="stock-compare-grid"
          className={`p20-compare-grid${groups.length === 1 ? ' p20-compare-grid-solo' : ''}`}
        >
          {groups.map((group) => (
            <div
              key={group.key}
              data-testid="stock-compare-card"
              className="p20-compare-card"
              style={{
                border: `1px solid ${token.colorBorderSecondary}`,
                borderRadius: token.borderRadiusLG,
                display: 'grid',
                gap: spacing[8],
                padding: spacing[8],
              }}
            >
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'baseline' }}>
              <strong>{group.productName}</strong>
              {group.productModel && <span style={{ color: token.colorTextSecondary }}>{group.productModel}</span>}
              {group.externalCode && <span style={{ color: token.colorTextSecondary }}>业务编码 {group.externalCode}</span>}
              <Tag>{group.ownerName}</Tag>
              {group.packages === 0 && group.weightGrams === 0 && <Tag>{copy.compare.zero}</Tag>}
              {group.hasGap && (
                <HintTooltip
                  title={copy.compare.gapDetail(
                    group.gapWarehouses.size,
                    group.gapPackages,
                    tonnes(group.gapWeightGrams),
                  )}
                  wrapperLabel={copy.compare.gap}
                >
                  <Tag color="error" tabIndex={0} data-testid="stock-compare-gap">
                    {copy.compare.gap}
                  </Tag>
                </HintTooltip>
              )}
              {group.hasGap && (
                <span data-testid="stock-compare-gap-detail" style={{ color: token.colorError }}>
                  {copy.compare.gapDetail(
                    group.gapWarehouses.size,
                    group.gapPackages,
                    tonnes(group.gapWeightGrams),
                  )}
                </span>
              )}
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
                {group.pendingUnknown
                  ? copy.compare.unknown
                  : group.pendingUnallocated
                    ? copy.compare.unallocated
                  : copy.compare.quantities(group.pendingPackages, tonnes(group.pendingWeightGrams))}
              </span>
              <span>
                {copy.compare.available}：
                {group.availableUnknown
                  ? copy.compare.unknown
                  : group.pendingUnallocated
                    ? copy.compare.unallocated
                  : copy.compare.quantities(group.availablePackages, tonnes(group.availableWeightGrams))}
              </span>
            </div>
            <div style={{ display: 'grid', gap: 4 }} data-testid="stock-compare-warehouses">
              {[...group.warehouses.values()].map((warehouse) => {
                const warehousePackages = warehouse.rows.reduce((sum, row) => sum + row.packages, 0);
                const warehouseWeight = warehouse.rows.reduce((sum, row) => sum + row.weightGrams, 0);
                const warehouseGapPackages = warehouse.rows.reduce((sum, row) => sum + (row.gapPackages ?? 0), 0);
                const warehouseGapWeight = warehouse.rows.reduce((sum, row) => sum + (row.gapWeightGrams ?? 0), 0);
                return (
                  <div key={`${warehouse.warehouseCode}-${warehouse.warehouseName}`} style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
                    <span>{warehouse.warehouseName || '未记录仓库'}</span>
                    <span style={{ color: token.colorTextSecondary }}>
                      {copy.compare.quantities(warehousePackages, tonnes(warehouseWeight))}
                    </span>
                    {(warehouseGapPackages > 0 || warehouseGapWeight > 0) && (
                      <span data-testid="stock-compare-warehouse-gap" style={{ color: token.colorError }}>
                        {copy.compare.gapWarehouse(warehouseGapPackages, tonnes(warehouseGapWeight))}
                      </span>
                    )}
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
