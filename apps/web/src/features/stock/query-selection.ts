import { useSyncExternalStore } from 'react';
import { webStockQueryListSchema, type WebStockQueryRow } from '@wms/contracts';
import { request } from '../../api/client';

/**
 * P19 统一选择（§4.1）：
 * - 表格勾选、行尾「加入已选」、清单「加入已选」、并排核对、客户图、按已选查截止读写同一集合；
 * - 稳定身份 = 层 + 仓库 + 货主 + 商品 + 批号/等级/具体件重（分行/桶行记录底层行身份）；
 * - 选择只保存在页面内存与同一路由会话（模块级 Map），刷新页面即失效，不写服务端/URL/保存视图；
 * - 换搜索、翻页、排序、返回后保留全部有效已选；数量以服务端 cells 重核结果为准；
 * - 失效/无当前库存行由重核结果显式提示并剔除；有效零库存保留。
 */
export interface SelectedStockRow {
  key: string;
  layer: string;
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
  hasGap: boolean;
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

export type SelectionOrigin = 'batch' | 'grade' | 'bucket' | 'layer';

interface Store {
  rows: SelectedStockRow[];
  listeners: Set<() => void>;
}

const stores = new Map<string, Store>();

function storeFor(identity: string): Store {
  const existing = stores.get(identity);
  if (existing) return existing;
  const created: Store = { rows: [], listeners: new Set() };
  stores.set(identity, created);
  return created;
}

function emit(store: Store): void {
  for (const listener of store.listeners) listener();
}

export function selectionKey(row: WebStockQueryRow, layer: string): string {
  return JSON.stringify([
    layer,
    row.warehouseCode,
    row.ownerCode,
    row.productCode,
    row.batchNo ?? null,
    row.grade ?? null,
    row.pieceWeightGrams ?? null,
  ]);
}

export function toSelectedRow(row: WebStockQueryRow, layer: string, originFrom?: SelectionOrigin): SelectedStockRow {
  const pendingUnallocated = row.pendingAllocation === 'unallocated';
  return {
    key: selectionKey(row, layer),
    layer,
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
    pendingPackages: pendingUnallocated ? 0 : row.pending.packages,
    pendingWeightGrams: pendingUnallocated ? 0 : row.pending.weightGrams,
    availablePackages: pendingUnallocated ? 0 : row.available.packages,
    availableWeightGrams: pendingUnallocated ? 0 : row.available.weightGrams,
    hasGap: Boolean(row.hasGap),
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
  return rows.map((row) => toSelectedRow(row, layer, originFrom));
}

/** 已选精确组合：owner + warehouse + product（去重，顺序保留）。 */
export function selectionCells(rows: SelectedStockRow[]): [string, string, string][] {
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

export interface StockSelectionSummary {
  lines: number;
  products: number;
  owners: number;
  packages: number;
  weightGrams: number;
}

/** 底栏合计：只累加服务端返回的包/吨（不重算库存口径）。 */
export function selectionSummary(rows: SelectedStockRow[]): StockSelectionSummary {
  const products = new Set<string>();
  const owners = new Set<string>();
  let packages = 0;
  let weightGrams = 0;
  for (const row of rows) {
    products.add(JSON.stringify([row.ownerCode, row.productCode]));
    owners.add(row.ownerCode);
    packages += row.packages;
    weightGrams += row.weightGrams;
  }
  return { lines: rows.length, products: products.size, owners: owners.size, packages, weightGrams };
}

function splitOfSelected(row: SelectedStockRow): string | undefined {
  if (row.pieceWeightGrams !== undefined) return 'bucket';
  if (row.batchNo != null && row.grade != null) return 'batch-grade';
  if (row.batchNo != null) return 'batch';
  if (row.grade != null) return 'grade';
  return undefined;
}

export interface StockSelectionRecheck {
  rows: SelectedStockRow[];
  missingKeys: string[];
}

/**
 * 出图/并排/按已选查截止前重核：按「层 + 分行模式」分组，用精确 cells 只读查询服务端当前数量；
 * 失效/无当前库存的身份返回 missingKeys（由调用方提示并剔除），零库存有效行保留。
 */
export async function recheckStockSelection(rows: SelectedStockRow[]): Promise<StockSelectionRecheck> {
  if (!rows.length) return { rows: [], missingKeys: [] };
  const originByKey = new Map(rows.filter((row) => row.originFrom).map((row) => [row.key, row.originFrom!]));
  const groups = new Map<string, SelectedStockRow[]>();
  for (const row of rows) {
    const signature = JSON.stringify([row.layer, splitOfSelected(row) ?? '']);
    const list = groups.get(signature) ?? [];
    list.push(row);
    groups.set(signature, list);
  }
  const freshByKey = new Map<string, SelectedStockRow>();
  for (const [signature, groupRows] of groups) {
    const [layer, split] = JSON.parse(signature) as [string, string];
    const cells = selectionCells(groupRows);
    for (let index = 0; index < cells.length; index += 200) {
      const chunk = cells.slice(index, index + 200);
      const params: Record<string, string> = {
        scope: 'inventory',
        cells: JSON.stringify(chunk),
        view: 'rows',
        page: '1',
        pageSize: '200',
      };
      if (layer === 'aggregate') params.layer = 'aggregate';
      if (split) params.split = split;
      const result = await request(`/web/lists/stock?${new URLSearchParams(params)}`, webStockQueryListSchema);
      for (const item of result.items) {
        const selected = toSelectedRow(item, layer);
        const origin = originByKey.get(selected.key);
        freshByKey.set(selected.key, origin ? { ...selected, originFrom: origin } : selected);
      }
    }
  }
  const fresh: SelectedStockRow[] = [];
  const missingKeys: string[] = [];
  for (const row of rows) {
    const found = freshByKey.get(row.key);
    if (found) fresh.push(found);
    else missingKeys.push(row.key);
  }
  return { rows: fresh, missingKeys };
}

export function useStockSelection(identity: string) {
  const store = storeFor(identity);
  const rows = useSyncExternalStore(
    (listener) => {
      store.listeners.add(listener);
      return () => store.listeners.delete(listener);
    },
    () => store.rows,
    () => store.rows,
  );
  const keys = new Set(rows.map((row) => row.key));
  const commit = (next: SelectedStockRow[]) => {
    store.rows = next;
    emit(store);
  };
  return {
    rows,
    keys,
    has: (row: WebStockQueryRow, layer: string) => keys.has(selectionKey(row, layer)),
    hasKey: (key: string) => keys.has(key),
    toggle: (row: WebStockQueryRow, layer: string, originFrom?: SelectionOrigin) => {
      const key = selectionKey(row, layer);
      const exists = store.rows.some((item) => item.key === key);
      commit(
        exists
          ? store.rows.filter((item) => item.key !== key)
          : [...store.rows, toSelectedRow(row, layer, originFrom)],
      );
    },
    /** 表格勾选：批量设置当前页行的选中状态（其他已选行保留）。 */
    setRowsSelected: (
      visible: WebStockQueryRow[],
      layer: string,
      selected: boolean,
      originFrom?: SelectionOrigin,
    ) => {
      const visibleKeys = new Set(visible.map((row) => selectionKey(row, layer)));
      if (selected) {
        const existing = new Set(store.rows.map((row) => row.key));
        const additions = visible
          .filter((row) => !existing.has(selectionKey(row, layer)))
          .map((row) => toSelectedRow(row, layer, originFrom));
        if (additions.length) commit([...store.rows, ...additions]);
        return;
      }
      commit(store.rows.filter((row) => !visibleKeys.has(row.key)));
    },
    /** 清单/加入已选：合并去重（同身份只保留一份，数量以最新服务端行覆盖）。 */
    addRows: (nextRows: SelectedStockRow[]) => {
      const incoming = new Map(nextRows.map((row) => [row.key, row]));
      const merged = store.rows.map((row) => incoming.get(row.key) ?? row);
      const existing = new Set(merged.map((row) => row.key));
      for (const row of nextRows) if (!existing.has(row.key)) merged.push(row);
      commit(merged);
    },
    removeKeys: (targetKeys: Iterable<string>) => {
      const set = new Set(targetKeys);
      if (!set.size) return;
      commit(store.rows.filter((row) => !set.has(row.key)));
    },
    /** 重核后：更新数量/字段，剔除缺失项，保留顺序。 */
    applyRecheck: (result: StockSelectionRecheck) => {
      commit(result.rows);
    },
    /** 可见行刷新时同步已选行的数量与名称：只更新仍存在的键，不补入新行。 */
    refresh: (visible: WebStockQueryRow[], layer: string) => {
      if (!store.rows.length || !visible.length) return;
      const snapshots = new Map(visible.map((row) => [selectionKey(row, layer), toSelectedRow(row, layer)]));
      let changed = false;
      const next = store.rows.map((item) => {
        const fresh = snapshots.get(item.key);
        if (!fresh) return item;
        if (
          fresh.packages === item.packages &&
          fresh.weightGrams === item.weightGrams &&
          fresh.externalCode === item.externalCode &&
          fresh.pendingPackages === item.pendingPackages &&
          fresh.availablePackages === item.availablePackages &&
          fresh.hasGap === item.hasGap
        )
          return item;
        changed = true;
        return item.originFrom ? { ...fresh, originFrom: item.originFrom } : fresh;
      });
      if (!changed) return;
      commit(next);
    },
    clear: () => {
      if (!store.rows.length) return;
      commit([]);
    },
  };
}

export type StockSelection = ReturnType<typeof useStockSelection>;
