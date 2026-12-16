import { stockLedgerHref } from '../reports/stock-ledger-link';

/**
 * P20（S10/N05）：库存详情/最近流水 → `/reports/stock-ledger` 统一链接。
 * - 保留 owner + warehouse + product 精确条件，避免只带模糊条件命中同码后缀；
 * - evidenceHref 兼容后端 `ownerCode/owner`、`warehouseCode/warehouseCodes/warehouse`、
 *   `productCode/product`，并补 owner。
 */
export function stockDetailLedgerHref(filters: {
  owner?: string;
  warehouse?: string;
  product?: string;
}): string {
  return stockLedgerHref({
    ...(filters.owner ? { owner: filters.owner } : {}),
    ...(filters.warehouse ? { warehouse: filters.warehouse } : {}),
    ...(filters.product ? { product: filters.product } : {}),
  });
}

export function stockLedgerEvidenceHref(href: string): string {
  const query = new URL(href, 'http://localhost').searchParams;
  return stockDetailLedgerHref({
    warehouse:
      query.get('warehouseCode') ?? query.get('warehouseCodes') ?? query.get('warehouse') ?? undefined,
    product: query.get('productCode') ?? query.get('product') ?? undefined,
    owner: query.get('ownerCode') ?? query.get('owner') ?? undefined,
  });
}
