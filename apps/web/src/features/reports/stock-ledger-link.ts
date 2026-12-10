import { stockLedgerDefaults } from './date-presets';

export interface StockLedgerLinkFilters {
  warehouse?: string;
  product?: string;
  owner?: string;
}

/**
 * 库存流水报表链接：原隐藏 `/stock/journal` 页面退役后，库存组内部入口统一指向 `/reports/stock-ledger`。
 * 流水接口只接受时间/货主/仓库/商品/层/类型/来源单等报表条件，不携带页面状态、UUID 或行 token。
 */
export function stockLedgerHref(filters: StockLedgerLinkFilters = {}): string {
  const { fromDay, toDay } = stockLedgerDefaults();
  const params = new URLSearchParams({ fromDay, toDay });
  if (filters.warehouse) params.set('warehouse', filters.warehouse);
  if (filters.product) params.set('product', filters.product);
  if (filters.owner) params.set('owner', filters.owner);
  return `/reports/stock-ledger?${params}`;
}
