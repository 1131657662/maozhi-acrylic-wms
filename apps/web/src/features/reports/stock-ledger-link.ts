import { stockLedgerDefaults } from './date-presets';

export interface StockLedgerLinkFilters {
  /** 仓库/商品/货主编码（兼容旧调用名）；统一输出精确参数 warehouseCodes/productCode/owner。 */
  warehouse?: string;
  product?: string;
  owner?: string;
  warehouseCode?: string;
  warehouseCodes?: string;
  productCode?: string;
  ownerCode?: string;
}

/**
 * 库存流水报表链接：原隐藏 `/stock/journal` 页面退役后，库存组内部入口统一指向 `/reports/stock-ledger`。
 * P20 S10/N05：旧 `warehouseCode/ownerCode/productCode` 与 `warehouse/product` 精确条件归一化为
 * `warehouseCodes/owner/productCode`（`003` 不再模糊命中 `1003`）；流水页读取旧 URL 时同样归一化。
 * 流水接口只接受时间/货主/仓库/商品/层/类型/来源单等报表条件，不携带页面状态、UUID 或行 token。
 */
export function stockLedgerHref(filters: StockLedgerLinkFilters = {}): string {
  const { fromDay, toDay } = stockLedgerDefaults();
  const params = new URLSearchParams({ fromDay, toDay });
  const warehouseCodes = filters.warehouseCodes ?? filters.warehouseCode ?? filters.warehouse;
  if (warehouseCodes) params.set('warehouseCodes', warehouseCodes);
  const productCode = filters.productCode ?? filters.product;
  if (productCode) params.set('productCode', productCode);
  const owner = filters.owner ?? filters.ownerCode;
  if (owner) params.set('owner', owner);
  return `/reports/stock-ledger?${params}`;
}
