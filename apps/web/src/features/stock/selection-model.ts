import {
  stockCellSelectionKey,
  type StockCellKey,
  type StockSelection,
  type WebStockQueryRow,
} from '@wms/contracts';

/**
 * P20（S01/S03/S04/S09/N03/N07/N10）库存选择纯逻辑：
 * - 选择保存完整精确身份：owner + warehouse + product + inventoryLayer + batchNo/grade/pieceWeightGrams；
 * - 选择键统一走契约 `stockCellSelectionKey`，跨 split/层重叠按包含关系收敛，避免重复累计；
 * - 未知待发/可发（pendingUnknown/availableUnknown）显式保留，不按 0 计；
 * - 重核按 cells 分块并按服务端 `total` 循环取全量，取不全时阻断而不是误判失效；
 * - `selection.missing` 与 `selection.outOfScope` 分开返回，Web 分示且不静默删除。
 */

export type SelectionLayer = 'all' | 'aggregate' | 'bucket';
export type SelectionOrigin = 'batch' | 'grade' | 'bucket' | 'layer';
/** 精确选择单次上限（列表 cells / 客户图 / 按已选查截止 / 只看已选共用；超限阻断不截断）。 */
export const STOCK_SELECTION_CELLS_MAX = 200;

export interface SelectedStockRow {
  key: string;
  layer: SelectionLayer;
  /** 完整精确身份：用于重核、客户图 selected、只看已选与按已选查截止。 */
  cell: StockCellKey;
  /** 服务端行底层身份（若返回）：split/层/桶行以此区分来源。 */
  identityKey?: string;
  warehouseCode: string;
  warehouseName: string;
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
  /** P20（S03）：待发/可发未知；数值字段仅兼容旧展示，任何渲染都必须先判未知标记。 */
  pendingUnknown: boolean;
  availableUnknown: boolean;
  hasGap: boolean;
  gapPackages?: number;
  gapWeightGrams?: number;
  gapWarehouseCount?: number;
  pendingUnallocated: boolean;
  batchNo?: string | null;
  grade?: string | null;
  pieceWeightGrams?: number;
  categoryName?: string | null;
  packageType?: string | null;
  packageColor?: string | null;
  strapColor?: string | null;
  unit?: string | null;
  customFields?: Record<string, string | number | boolean | null>;
  /**
   * T36：选择时的查询级范围来源（筛选级批号/等级/桶/单层）。分仓明细行本身不带 batch/grade，
   * 记录来源后按已选查截止仍能写 from=batch/grade/bucket/layer 并显示整款提示。
   */
  originFrom?: SelectionOrigin;
}

export type SelectionRowSource = Pick<
  WebStockQueryRow,
  | 'ownerCode'
  | 'warehouseCode'
  | 'productCode'
  | 'inventoryLayer'
  | 'batchNo'
  | 'grade'
  | 'pieceWeightGrams'
> & {
  pendingAllocation?: 'unallocated';
  pendingUnknown?: true;
  availableUnknown?: true;
};

/** 待发是否未知：优先显式标记（P20），旧分流行 `pendingAllocation='unallocated'` 也视为未知。 */
export function pendingUnknownOf(row: {
  pendingUnknown?: true;
  pendingAllocation?: 'unallocated';
}): boolean {
  return row.pendingUnknown === true || row.pendingAllocation === 'unallocated';
}

/** 可发是否未知：任一待发未知即未知（未按批分配时没有逐批可发依据）。 */
export function availableUnknownOf(row: {
  pendingUnknown?: true;
  availableUnknown?: true;
  pendingAllocation?: 'unallocated';
}): boolean {
  return row.availableUnknown === true || pendingUnknownOf(row);
}

function hasBucketDims(cell: StockCellKey): boolean {
  return cell.batchNo != null || cell.grade != null || cell.pieceWeightGrams !== undefined;
}

function allowsAggregate(cell: StockCellKey): boolean {
  return cell.inventoryLayer !== 'bucket' && !hasBucketDims(cell);
}

function allowsBucket(cell: StockCellKey): boolean {
  return cell.inventoryLayer !== 'aggregate';
}

function isWholeCell(cell: StockCellKey): boolean {
  return !hasBucketDims(cell) && (cell.inventoryLayer === undefined || cell.inventoryLayer === 'all');
}

/** 由展示行推导完整精确选择身份（层 + split/桶维度），不把未选批次/整 cell 带入。 */
export function selectedCellForRow(row: SelectionRowSource, layer: string): StockCellKey {
  const cell: StockCellKey = {
    ownerCode: row.ownerCode,
    warehouseCode: row.warehouseCode,
    productCode: row.productCode,
  };
  const dims = hasBucketDims(row as StockCellKey);
  if (row.inventoryLayer) cell.inventoryLayer = row.inventoryLayer;
  else if (layer === 'aggregate' || layer === 'bucket') cell.inventoryLayer = layer;
  if (dims) {
    if (cell.inventoryLayer === undefined || cell.inventoryLayer === 'all') cell.inventoryLayer = 'bucket';
    if (row.batchNo != null) cell.batchNo = row.batchNo;
    if (row.grade != null) cell.grade = row.grade;
    if (row.pieceWeightGrams !== undefined) cell.pieceWeightGrams = row.pieceWeightGrams;
  }
  return cell;
}

export function selectionKey(row: SelectionRowSource, layer: string): string {
  return stockCellSelectionKey(selectedCellForRow(row, layer));
}

export function cellKey(cell: StockCellKey): string {
  return stockCellSelectionKey(cell);
}

/** 与后端 `selectionCovers` 同口径：同一货主/仓库/商品内，outer 是否覆盖 inner。 */
export function selectionCovers(outer: StockCellKey, inner: StockCellKey): boolean {
  if (
    outer.ownerCode !== inner.ownerCode ||
    outer.warehouseCode !== inner.warehouseCode ||
    outer.productCode !== inner.productCode
  )
    return false;
  if (isWholeCell(outer)) return true;
  if (allowsAggregate(inner) && !allowsAggregate(outer)) return false;
  if (allowsBucket(inner) && !allowsBucket(outer)) return false;
  if (allowsBucket(inner)) {
    if (!hasBucketDims(outer) && !hasBucketDims(inner)) return true;
    if (hasBucketDims(outer) && !hasBucketDims(inner)) return false;
    if (!hasBucketDims(outer) && hasBucketDims(inner)) return true;
    if (outer.batchNo != null && outer.batchNo !== inner.batchNo) return false;
    if (outer.grade != null && outer.grade !== inner.grade) return false;
    if (outer.pieceWeightGrams !== undefined && outer.pieceWeightGrams !== inner.pieceWeightGrams) return false;
  }
  return true;
}

/** 同一格内收敛重叠选择：保留更宽覆盖者，完全相同的去重。 */
export function normalizeSelectionCells(cells: StockCellKey[]): StockCellKey[] {
  const result: StockCellKey[] = [];
  for (const cell of cells) {
    if (result.some((existing) => selectionCovers(existing, cell))) continue;
    for (let index = result.length - 1; index >= 0; index -= 1) {
      if (selectionCovers(cell, result[index]!)) result.splice(index, 1);
    }
    result.push(cell);
  }
  return result;
}

/** 收敛已选行：先按精确 key 覆盖旧行，再按包含关系剔除被覆盖的窄选择。 */
export function normalizeSelectedRows<T extends { key: string; cell: StockCellKey }>(rows: T[]): T[] {
  const byKey = new Map<string, T>();
  const order: string[] = [];
  for (const row of rows) {
    if (!byKey.has(row.key)) order.push(row.key);
    byKey.set(row.key, row);
  }
  const ordered = order.map((key) => byKey.get(key)!);
  const result: T[] = [];
  for (const row of ordered) {
    if (result.some((existing) => selectionCovers(existing.cell, row.cell))) continue;
    for (let index = result.length - 1; index >= 0; index -= 1) {
      if (selectionCovers(row.cell, result[index]!.cell)) result.splice(index, 1);
    }
    result.push(row);
  }
  return result;
}

export function toSelectedRow(
  row: WebStockQueryRow,
  layer: string,
  originFrom?: SelectionOrigin,
): SelectedStockRow {
  const cell = selectedCellForRow(row as SelectionRowSource, layer);
  const pendingUnknown = pendingUnknownOf(row as SelectionRowSource);
  const availableUnknown = availableUnknownOf(row as SelectionRowSource);
  const pendingUnallocated = row.pendingAllocation === 'unallocated';
  const gap = row.gap;
  return {
    key: cellKey(cell),
    layer: (layer === 'aggregate' || layer === 'bucket' ? layer : 'all') as SelectionLayer,
    cell,
    ...(row.identityKey ? { identityKey: row.identityKey } : {}),
    warehouseCode: row.warehouseCode,
    warehouseName: row.warehouseName,
    ownerCode: row.ownerCode,
    ownerName: row.ownerName,
    productCode: row.productCode,
    productName: row.productName,
    productModel: row.productModel,
    externalCode: row.externalCode ?? null,
    packages: row.packages,
    weightGrams: row.weightGrams,
    pendingPackages: pendingUnknown ? 0 : row.pending.packages,
    pendingWeightGrams: pendingUnknown ? 0 : row.pending.weightGrams,
    availablePackages: availableUnknown ? 0 : row.available.packages,
    availableWeightGrams: availableUnknown ? 0 : row.available.weightGrams,
    pendingUnknown,
    availableUnknown,
    hasGap: Boolean(row.hasGap),
    ...(gap ? { gapPackages: gap.packages, gapWeightGrams: gap.weightGrams } : {}),
    ...(row.gapWarehouseCount !== undefined ? { gapWarehouseCount: row.gapWarehouseCount } : {}),
    pendingUnallocated,
    ...(row.batchNo == null ? {} : { batchNo: row.batchNo }),
    ...(row.grade == null ? {} : { grade: row.grade }),
    ...(row.pieceWeightGrams == null ? {} : { pieceWeightGrams: row.pieceWeightGrams }),
    ...(row.categoryName == null ? {} : { categoryName: row.categoryName }),
    ...(row.packageType == null ? {} : { packageType: row.packageType }),
    ...(row.packageColor == null ? {} : { packageColor: row.packageColor }),
    ...(row.strapColor == null ? {} : { strapColor: row.strapColor }),
    ...(row.unit == null ? {} : { unit: row.unit }),
    ...(row.customFields == null ? {} : { customFields: row.customFields }),
    ...(originFrom ? { originFrom } : {}),
  };
}

export function rowsToSelection(
  rows: WebStockQueryRow[],
  layer: string,
  originFrom?: SelectionOrigin,
): SelectedStockRow[] {
  return normalizeSelectedRows(rows.map((row) => toSelectedRow(row, layer, originFrom)));
}

/** 列表/客户图/只看已选/重核共用的精确 cells（对象形式，含层与批号/等级/件重）。 */
export function selectionCells(rows: SelectedStockRow[]): StockCellKey[] {
  const seen = new Set<string>();
  const cells: StockCellKey[] = [];
  for (const row of rows) {
    const key = cellKey(row.cell);
    if (seen.has(key)) continue;
    seen.add(key);
    cells.push(row.cell);
  }
  return normalizeSelectionCells(cells);
}

/**
 * 按已选查截止的 cells：as-of 只接受 `[owner, warehouse, product]` 三元组；
 * 精确层/桶身份在截止侧按整款全部层处理（由 from 标记与确认提示说明范围变化）。
 */
export function selectionAsOfCells(rows: SelectedStockRow[]): [string, string, string][] {
  const seen = new Set<string>();
  const cells: [string, string, string][] = [];
  for (const row of rows) {
    const key = JSON.stringify([row.ownerCode, row.warehouseCode, row.productCode]);
    if (seen.has(key)) continue;
    seen.add(key);
    cells.push([row.ownerCode, row.warehouseCode, row.productCode]);
  }
  return cells;
}

/** 选择集合的层参数：全部选中项同属某一显式层时传该层，否则交给每 cell 的 inventoryLayer。 */
export function selectionLayerOfCells(cells: StockCellKey[]): SelectionLayer {
  const layers = new Set(cells.map((cell) => cell.inventoryLayer));
  if (layers.size === 1 && !layers.has(undefined) && !layers.has('all')) {
    const [only] = [...layers];
    return only as SelectionLayer;
  }
  return 'all';
}

export interface StockSelectionSummary {
  lines: number;
  products: number;
  owners: number;
  packages: number;
  weightGrams: number;
  pendingUnknown: boolean;
  availableUnknown: boolean;
}

/** 底栏合计：只累加服务端返回的包/吨（不重算库存口径），并标出未知待发/可发。 */
export function selectionSummary(rows: SelectedStockRow[]): StockSelectionSummary {
  const products = new Set<string>();
  const owners = new Set<string>();
  let packages = 0;
  let weightGrams = 0;
  let pendingUnknown = false;
  let availableUnknown = false;
  for (const row of rows) {
    products.add(JSON.stringify([row.ownerCode, row.productCode]));
    owners.add(row.ownerCode);
    packages += row.packages;
    weightGrams += row.weightGrams;
    pendingUnknown = pendingUnknown || row.pendingUnknown;
    availableUnknown = availableUnknown || row.availableUnknown;
  }
  return {
    lines: rows.length,
    products: products.size,
    owners: owners.size,
    packages,
    weightGrams,
    pendingUnknown,
    availableUnknown,
  };
}

export interface RecheckPageResult {
  items: WebStockQueryRow[];
  total: number;
  selection?: StockSelection;
}

export type RecheckFetcher = (params: Record<string, string>) => Promise<RecheckPageResult>;

export interface RecheckPageCollection {
  items: WebStockQueryRow[];
  selection?: StockSelection;
  complete: boolean;
}

export const RECHECK_PAGE_SIZE = 200;
export const RECHECK_CELLS_CHUNK = 200;
export const RECHECK_MAX_PAGES = 500;

function mergeSelections(left: StockSelection | undefined, right: StockSelection | undefined): StockSelection | undefined {
  if (!left) return right;
  if (!right) return left;
  return {
    requested: left.requested + right.requested,
    matched: left.matched + right.matched,
    missing: [...left.missing, ...right.missing],
    outOfScope: [...left.outOfScope, ...right.outOfScope],
    zeroStockCount: left.zeroStockCount + right.zeroStockCount,
  };
}

/**
 * S04：按 cells 分块、每块按服务端 total 循环取全量；
 * 取不全（total 仍有剩余但结果不足一页/超过安全页数）时返回 complete=false，调用方必须阻断而非误判失效。
 */
export async function fetchAllRecheckRows(
  cellsChunk: StockCellKey[],
  fetchPage: RecheckFetcher,
  pageSize = RECHECK_PAGE_SIZE,
): Promise<RecheckPageCollection> {
  const items: WebStockQueryRow[] = [];
  let selection: StockSelection | undefined;
  let total = 0;
  for (let page = 1; page <= RECHECK_MAX_PAGES; page += 1) {
    const result = await fetchPage({
      scope: 'inventory',
      cells: JSON.stringify(cellsChunk),
      view: 'rows',
      page: String(page),
      pageSize: String(pageSize),
    });
    items.push(...result.items);
    selection = mergeSelections(selection, result.selection);
    total = result.total;
    if (items.length >= total) return { items, selection, complete: true };
    if (result.items.length < pageSize) return { items, selection, complete: false };
  }
  return { items, selection, complete: false };
}

export interface StockSelectionRecheck {
  rows: SelectedStockRow[];
  missingKeys: string[];
  outOfScopeKeys: string[];
  incomplete: boolean;
  requested: number;
  matched: number;
  zeroStockCount: number;
}

/**
 * 本地重核（可注入 fetcher 便于单测）：
 * - 先按精确身份收敛重叠选择；
 * - 分块（≤200 cells）按 total 循环取全量，任何一块取不全即整次 incomplete，不剔除任何行；
 * - 分类以服务端 `selection.missing` / `selection.outOfScope` 为准；缺失行从选择中剔除并提示重选，
 *   筛选外/不可见单独返回给调用方分示，不当作缺失/零库存。
 */
export async function recheckStockSelectionWith(
  rows: SelectedStockRow[],
  fetchPage: RecheckFetcher,
  pageSize = RECHECK_PAGE_SIZE,
): Promise<StockSelectionRecheck> {
  const normalized = normalizeSelectedRows(rows);
  if (!normalized.length) {
    return {
      rows: [],
      missingKeys: [],
      outOfScopeKeys: [],
      incomplete: false,
      requested: 0,
      matched: 0,
      zeroStockCount: 0,
    };
  }
  const cells = normalizeSelectionCells(normalized.map((row) => row.cell));
  const collected: WebStockQueryRow[] = [];
  let selection: StockSelection | undefined;
  let complete = true;
  for (let index = 0; index < cells.length; index += RECHECK_CELLS_CHUNK) {
    const chunk = cells.slice(index, index + RECHECK_CELLS_CHUNK);
    const result = await fetchAllRecheckRows(chunk, fetchPage, pageSize);
    collected.push(...result.items);
    selection = mergeSelections(selection, result.selection);
    if (!result.complete) complete = false;
  }
  const requested = selection?.requested ?? cells.length;
  if (!complete) {
    return {
      rows: normalized,
      missingKeys: [],
      outOfScopeKeys: [],
      incomplete: true,
      requested,
      matched: selection?.matched ?? 0,
      zeroStockCount: selection?.zeroStockCount ?? 0,
    };
  }
  const freshByKey = new Map<string, SelectedStockRow>();
  for (const item of collected) {
    const fresh = toSelectedRow(item, 'all');
    freshByKey.set(fresh.key, fresh);
  }
  const outOfScopeKeys = selection?.outOfScope ?? [];
  const outOfScopeSet = new Set(outOfScopeKeys);
  const backendMissing = new Set(selection?.missing ?? []);
  const fresh: SelectedStockRow[] = [];
  const missingKeys: string[] = [];
  for (const row of normalized) {
    const found = freshByKey.get(row.key);
    if (found) {
      fresh.push(row.originFrom ? { ...found, originFrom: row.originFrom } : found);
      continue;
    }
    if (outOfScopeSet.has(row.key)) {
      // N07：筛选外/不可见不得静默删除，也不得当作失效；保留原已选行由调用方分示并显式处理。
      fresh.push(row);
      continue;
    }
    missingKeys.push(row.key);
  }
  for (const key of backendMissing) {
    if (!outOfScopeSet.has(key) && !missingKeys.includes(key)) missingKeys.push(key);
  }
  return {
    rows: fresh,
    missingKeys,
    outOfScopeKeys,
    incomplete: false,
    requested,
    matched: selection?.matched ?? fresh.length,
    zeroStockCount: selection?.zeroStockCount ?? 0,
  };
}

/** 选择中是否含未知待发/可发（用于并排/已选栏提示）。 */
export function selectionUnknownState(rows: SelectedStockRow[]): {
  pendingUnknown: boolean;
  availableUnknown: boolean;
} {
  let pendingUnknown = false;
  let availableUnknown = false;
  for (const row of rows) {
    pendingUnknown = pendingUnknown || row.pendingUnknown;
    availableUnknown = availableUnknown || row.availableUnknown;
  }
  return { pendingUnknown, availableUnknown };
}

export interface SelectionCompareWarehouse {
  warehouseCode: string;
  warehouseName: string;
  rows: SelectedStockRow[];
}

export interface SelectionCompareGroup {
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
  /** 任一已选行待发未知即未知（并排不把未知补 0/按比例）。 */
  pendingUnknown: boolean;
  availableUnknown: boolean;
  hasGap: boolean;
  gapPackages: number;
  gapWeightGrams: number;
  gapWarehouses: Set<string>;
  warehouses: Map<string, SelectionCompareWarehouse>;
}

/** 并排核对分组（货主+商品）：按行保留缺口、跨仓不抵销；未知待发/可发任一即未知。 */
export function groupSelectionForCompare(rows: SelectedStockRow[]): SelectionCompareGroup[] {
  const map = new Map<string, SelectionCompareGroup>();
  for (const row of rows) {
    const key = JSON.stringify([row.ownerCode, row.productCode]);
    const group =
      map.get(key) ??
      ({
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
        pendingUnknown: false,
        availableUnknown: false,
        hasGap: false,
        gapPackages: 0,
        gapWeightGrams: 0,
        gapWarehouses: new Set<string>(),
        warehouses: new Map<string, SelectionCompareWarehouse>(),
      } satisfies SelectionCompareGroup);
    group.packages += row.packages;
    group.weightGrams += row.weightGrams;
    group.pendingPackages += row.pendingPackages;
    group.pendingWeightGrams += row.pendingWeightGrams;
    group.availablePackages += row.availablePackages;
    group.availableWeightGrams += row.availableWeightGrams;
    group.pendingUnallocated = group.pendingUnallocated && row.pendingUnallocated;
    group.pendingUnknown = group.pendingUnknown || row.pendingUnknown;
    group.availableUnknown = group.availableUnknown || row.availableUnknown;
    group.hasGap = group.hasGap || row.hasGap;
    const rowGapPackages = row.gapPackages ?? 0;
    const rowGapWeight = row.gapWeightGrams ?? 0;
    if (rowGapPackages || rowGapWeight) {
      group.gapPackages += rowGapPackages;
      group.gapWeightGrams += rowGapWeight;
      group.gapWarehouses.add(row.warehouseCode);
    }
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
}

/**
 * S07/N10：只看已选查询参数——精确 cells（含层/批号/等级/件重）+ 保留原 split，
 * 分页/排序使用当前 URL 条件（真实有效）；cells 为空或超限返回 null（阻断，不回退当前筛选）。
 */
export function buildOnlySelectedParams(
  rows: SelectedStockRow[],
  options: { page?: string; pageSize?: string; sortBy?: string; direction?: string; split?: string | null },
): Record<string, string> | null {
  const cells = selectionCells(rows);
  if (!cells.length || cells.length > STOCK_SELECTION_CELLS_MAX) return null;
  const params: Record<string, string> = {
    scope: 'inventory',
    cells: JSON.stringify(cells),
    page: options.page ?? '1',
    pageSize: options.pageSize ?? '50',
    sortBy: options.sortBy ?? 'warehouseCode',
    direction: options.direction ?? 'asc',
  };
  if (options.split) params.split = options.split;
  const layer = selectionLayerOfCells(cells);
  if (layer !== 'all') params.layer = layer;
  return params;
}

function serializeSearchParams(params: URLSearchParams): string {
  const text = params.toString();
  return text ? `?${text}` : '';
}

/** S07：进入只看已选时保存进入前完整查询快照，并只重置页码（分页/排序在视图内真实生效）。 */
export function enterOnlySelectedLocation(search: string): { snapshot: string; next: string } {
  const snapshot = search;
  const params = new URLSearchParams(search);
  params.delete('page');
  return { snapshot, next: serializeSearchParams(params) };
}

/** S07：退出只看已选时原子恢复进入前快照（条件/页/排序/split 原样恢复）。 */
export function restoreOnlySelectedLocation(snapshot: string | null): string {
  return snapshot ?? '';
}

export interface OnlySelectedScrollPosition {
  /** 页面（窗口）滚动位置。 */
  windowY: number;
  /** 结果表体内部滚动位置。 */
  tableTop: number;
}

/** S07/F-04：滚动快照只接受非负有限数，异常值回退 0（不把 NaN/负数写入恢复目标）。 */
export function normalizeOnlySelectedScroll(input: {
  windowY?: number | null;
  tableTop?: number | null;
}): OnlySelectedScrollPosition {
  const safe = (value: number | null | undefined) =>
    typeof value === 'number' && Number.isFinite(value) && value > 0 ? Math.round(value) : 0;
  return { windowY: safe(input.windowY), tableTop: safe(input.tableTop) };
}

/** S07/F-04：只看已选的返回匹配键（忽略分页/排序；保留筛选/split/层等范围条件）。 */
export function onlySelectedRouteKey(search: string): string {
  const params = new URLSearchParams(search);
  for (const key of ['page', 'pageSize', 'sortBy', 'direction']) params.delete(key);
  return [...params.entries()]
    .sort(([leftKey, leftValue], [rightKey, rightValue]) =>
      leftKey === rightKey ? leftValue.localeCompare(rightValue) : leftKey.localeCompare(rightKey),
    )
    .map(([key, value]) => `${key}=${value}`)
    .join('&');
}

export interface OnlySelectedSession {
  /** 进入只看已选前的原查询 search（含页/排序/split）。 */
  snapshot: string;
  /** 原查询的非分页范围键（用于从详情/流水返回时识别同一范围）。 */
  routeKey: string;
  pathname: string;
  /** 进入只看已选前的浏览器历史条目索引（R2-F-01：浏览器返回判定，不污染 history.state）。 */
  baseIdx?: number;
  scroll: OnlySelectedScrollPosition;
}

/** 浏览器返回/详情返回后，当前地址是否仍属于进入只看已选前的同一查询范围。 */
export function isOnlySelectedReturn(
  session: OnlySelectedSession,
  pathname: string,
  search: string,
): boolean {
  return session.pathname === pathname && session.routeKey === onlySelectedRouteKey(search);
}

/**
 * S07/R2-F-01：浏览器返回/前进后是否离开只看已选（回到进入前历史条目或更早）。
 * 历史条目索引来自 history.state.idx；视图内分页/排序产生的条目索引 > 进入前基准，不误退出。
 */
export function isOnlySelectedHistoryExit(
  baseIdx: number | null | undefined,
  currentIdx: unknown,
): boolean {
  if (typeof baseIdx !== 'number' || !Number.isFinite(baseIdx)) return true;
  if (typeof currentIdx !== 'number' || !Number.isFinite(currentIdx)) return true;
  return currentIdx <= baseIdx;
}
