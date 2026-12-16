import { useSyncExternalStore } from 'react';
import { webStockQueryListSchema, type WebStockQueryRow } from '@wms/contracts';
import { request } from '../../api/client';
import {
  normalizeSelectedRows,
  recheckStockSelectionWith,
  selectionKey,
  toSelectedRow,
  type RecheckFetcher,
  type SelectedStockRow,
  type SelectionOrigin,
  type StockSelectionRecheck,
} from './selection-model';

export * from './selection-model';

/**
 * P19/P20 统一选择（§4.1 / P20 S01 S03 S04 S09 N03 N07 N10）：
 * - 表格勾选、行尾「加入已选」、清单「加入已选」、并排核对、客户图、按已选查截止、只看已选读写同一集合；
 * - 稳定身份 = 完整精确身份（owner+warehouse+product+inventoryLayer+batchNo/grade/pieceWeightGrams），
 *   使用契约 `stockCellSelectionKey` 并优先消费服务端行 `identityKey`；
 * - 跨 split/层重叠按包含关系收敛去重，合计在已选/并排/客户图/只看已选同源；
 * - 选择只保存在页面内存与同一路由会话（模块级 Map），刷新页面即失效，不写服务端/URL/保存视图；
 * - 未知待发/可发（pendingUnknown/availableUnknown）显式保留，不按 0 计；
 * - 数量以服务端精确 cells 重核结果为准；失效（missing）、筛选外/不可见（outOfScope）与零库存分示。
 */
export type { SelectedStockRow, SelectionOrigin } from './selection-model';

interface Store {
  version: number;
  rows: SelectedStockRow[];
  listeners: Set<() => void>;
}

/** P20：选择身份格式升级（旧三元组/旧 key）；内存中旧版本选择直接清理，不迁移。 */
const SELECTION_VERSION = 2;
const stores = new Map<string, Store>();

function storeFor(identity: string): Store {
  const existing = stores.get(identity);
  if (existing) {
    if (existing.version !== SELECTION_VERSION) {
      existing.version = SELECTION_VERSION;
      existing.rows = [];
    }
    return existing;
  }
  const created: Store = { version: SELECTION_VERSION, rows: [], listeners: new Set() };
  stores.set(identity, created);
  return created;
}

function emit(store: Store): void {
  for (const listener of store.listeners) listener();
}

/** 合并去重：同 key 以新行覆盖旧值；包含关系由 normalizeSelectedRows 收敛（整格覆盖部分桶等）。 */
function mergeRows(current: SelectedStockRow[], incoming: SelectedStockRow[]): SelectedStockRow[] {
  const incomingByKey = new Map(incoming.map((row) => [row.key, row]));
  const existingKeys = new Set(current.map((row) => row.key));
  const merged = current.map((row) => incomingByKey.get(row.key) ?? row);
  for (const row of incoming) if (!existingKeys.has(row.key)) merged.push(row);
  return normalizeSelectedRows(merged);
}

/** 出图/并排/按已选查截止/只看已选前重核：分块按 total 取全量，取不全/缺失/筛选外分别返回。 */
export async function recheckStockSelection(
  rows: SelectedStockRow[],
  fetchPage?: RecheckFetcher,
): Promise<StockSelectionRecheck> {
  const fetcher: RecheckFetcher =
    fetchPage ??
    ((params) =>
      request(`/web/lists/stock?${new URLSearchParams(params)}`, webStockQueryListSchema));
  return recheckStockSelectionWith(rows, fetcher);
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
          : mergeRows(store.rows, [toSelectedRow(row, layer, originFrom)]),
      );
    },
    /** 表格勾选：批量设置当前页行的选中状态（其他已选行保留，重叠选择自动收敛）。 */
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
        if (additions.length) commit(mergeRows(store.rows, additions));
        return;
      }
      commit(store.rows.filter((row) => !visibleKeys.has(row.key)));
    },
    /** 清单/加入已选：合并去重（同身份只保留一份，数量以最新服务端行覆盖），并收敛重叠选择。 */
    addRows: (nextRows: SelectedStockRow[]) => {
      if (!nextRows.length) return;
      commit(mergeRows(store.rows, normalizeSelectedRows(nextRows)));
    },
    removeKeys: (targetKeys: Iterable<string>) => {
      const set = new Set(targetKeys);
      if (!set.size) return;
      commit(store.rows.filter((row) => !set.has(row.key)));
    },
    /** 重核后：更新数量/字段，剔除缺失项，保留顺序；筛选外/不可见行不在此被静默删除（由调用方分示）。 */
    applyRecheck: (result: StockSelectionRecheck) => {
      commit(result.incomplete ? result.rows : normalizeSelectedRows(result.rows));
    },
    /** 可见行刷新时同步已选行的数量、未知标记与名称：只更新仍存在的键，不补入新行。 */
    refresh: (visible: WebStockQueryRow[], layer: string) => {
      if (!store.rows.length || !visible.length) return;
      const snapshots = new Map(
        visible.map((row) => [selectionKey(row, layer), toSelectedRow(row, layer)]),
      );
      let changed = false;
      const next = store.rows.map((item) => {
        const fresh = snapshots.get(item.key);
        if (!fresh) return item;
        const same =
          fresh.packages === item.packages &&
          fresh.weightGrams === item.weightGrams &&
          fresh.externalCode === item.externalCode &&
          fresh.pendingPackages === item.pendingPackages &&
          fresh.pendingWeightGrams === item.pendingWeightGrams &&
          fresh.availablePackages === item.availablePackages &&
          fresh.availableWeightGrams === item.availableWeightGrams &&
          fresh.pendingUnknown === item.pendingUnknown &&
          fresh.availableUnknown === item.availableUnknown &&
          fresh.hasGap === item.hasGap &&
          fresh.gapPackages === item.gapPackages &&
          fresh.gapWeightGrams === item.gapWeightGrams &&
          fresh.gapWarehouseCount === item.gapWarehouseCount;
        if (same) return item;
        changed = true;
        return {
          ...fresh,
          cell: item.cell,
          layer: item.layer,
          ...(item.originFrom ? { originFrom: item.originFrom } : {}),
        };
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
