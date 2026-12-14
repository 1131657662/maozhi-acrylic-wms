import { useSyncExternalStore } from 'react';
import type { WebStockQueryRow } from '@wms/contracts';

/**
 * P17 跨搜索已选（§4.2）：
 * - 稳定身份 = 仓库 + 货主 + 商品（分行时再加批号/等级/具体件重 + 当前层）；
 * - 只保存在页面内存与同一路由会话（模块级 Map），刷新页面即失效，不写服务端；
 * - 换搜索/翻页/返回后仍保留；失效行由页面在可见数据刷新时更新，出图/核对只取当前可见交集；
 * - 不改变导出范围，也不新增「导出已选」入口。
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
  batchNo?: string | null;
  grade?: string | null;
  pieceWeightGrams?: number;
}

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

export function toSelectedRow(row: WebStockQueryRow, layer: string): SelectedStockRow {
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
    ...(row.batchNo == null ? {} : { batchNo: row.batchNo }),
    ...(row.grade == null ? {} : { grade: row.grade }),
    ...(row.pieceWeightGrams == null ? {} : { pieceWeightGrams: row.pieceWeightGrams }),
  };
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
  return {
    rows,
    keys,
    has: (row: WebStockQueryRow, layer: string) => keys.has(selectionKey(row, layer)),
    toggle: (row: WebStockQueryRow, layer: string) => {
      const key = selectionKey(row, layer);
      const exists = store.rows.some((item) => item.key === key);
      store.rows = exists ? store.rows.filter((item) => item.key !== key) : [...store.rows, toSelectedRow(row, layer)];
      emit(store);
    },
    /** 可见行刷新时同步已选行的数量与名称：只更新仍存在的键，不补入新行。 */
    refresh: (visible: WebStockQueryRow[], layer: string) => {
      if (!store.rows.length || !visible.length) return;
      const snapshots = new Map(visible.map((row) => [selectionKey(row, layer), toSelectedRow(row, layer)]));
      let changed = false;
      const next = store.rows.map((item) => {
        const fresh = snapshots.get(item.key);
        if (!fresh) return item;
        if (fresh.packages === item.packages && fresh.weightGrams === item.weightGrams && fresh.externalCode === item.externalCode)
          return item;
        changed = true;
        return fresh;
      });
      if (!changed) return;
      store.rows = next;
      emit(store);
    },
    clear: () => {
      if (!store.rows.length) return;
      store.rows = [];
      emit(store);
    },
  };
}

export type StockSelection = ReturnType<typeof useStockSelection>;
