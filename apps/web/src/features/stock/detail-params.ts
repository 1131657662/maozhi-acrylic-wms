import { WEB_LIST_PAGE_SIZES } from '@wms/contracts';

export type DetailPageSize = (typeof WEB_LIST_PAGE_SIZES)[number];
export type WarehouseDetailSort = 'productName' | 'packages' | 'weightGrams' | 'lastMovementAt';

const WAREHOUSE_SORTS: readonly WarehouseDetailSort[] = [
  'productName',
  'packages',
  'weightGrams',
  'lastMovementAt',
];

export interface WarehouseDetailParams {
  owner: string[];
  product: string;
  /** P20（N05/S10）：精确商品编码（来自商品详情互链或精确筛选）；与文本 product 并存由服务端 AND。 */
  productCode?: string;
  page: number;
  pageSize: DetailPageSize;
  sortBy: WarehouseDetailSort;
  direction: 'asc' | 'desc';
}

export interface ProductDetailParams {
  warehouse?: string;
  owner: string[];
  page: number;
  pageSize: DetailPageSize;
}

function codes(value: string | null): string[] {
  return (value ?? '')
    .split(',')
    .map((code) => code.trim())
    .filter(Boolean);
}

function pageSize(value: string | null): DetailPageSize {
  const parsed = Number(value);
  return WEB_LIST_PAGE_SIZES.includes(parsed as DetailPageSize) ? (parsed as DetailPageSize) : 20;
}

function page(value: string | null): number {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed >= 1 ? Math.min(parsed, 100000) : 1;
}

function sort(value: string | null): WarehouseDetailSort {
  return WAREHOUSE_SORTS.includes(value as WarehouseDetailSort) ? (value as WarehouseDetailSort) : 'weightGrams';
}

function direction(value: string | null): 'asc' | 'desc' {
  return value === 'asc' ? 'asc' : 'desc';
}

/** URL 只放业务条件：仓库/商品详情不写内部 ID/UUID。 */
export function parseWarehouseDetailParams(search: URLSearchParams): WarehouseDetailParams {
  const productCode = (search.get('productCode') ?? '').trim();
  return {
    owner: codes(search.get('owner')),
    product: (search.get('product') ?? '').trim(),
    ...(productCode ? { productCode } : {}),
    page: page(search.get('page')),
    pageSize: pageSize(search.get('pageSize')),
    sortBy: sort(search.get('sortBy')),
    direction: direction(search.get('direction')),
  };
}

export function parseProductDetailParams(search: URLSearchParams): ProductDetailParams {
  const warehouse = (search.get('warehouse') ?? '').trim();
  return {
    ...(warehouse ? { warehouse } : {}),
    owner: codes(search.get('owner')),
    page: page(search.get('page')),
    pageSize: pageSize(search.get('pageSize')),
  };
}

function append(search: URLSearchParams, key: string, value: string | number | undefined): void {
  if (value === undefined || value === '') search.delete(key);
  else search.set(key, String(value));
}

export function warehouseDetailSearch(params: WarehouseDetailParams): string {
  const search = new URLSearchParams();
  append(search, 'owner', params.owner.join(','));
  append(search, 'product', params.product);
  append(search, 'productCode', params.productCode);
  append(search, 'page', params.page);
  append(search, 'pageSize', params.pageSize);
  append(search, 'sortBy', params.sortBy);
  append(search, 'direction', params.direction);
  return search.toString();
}

export function productDetailSearch(params: ProductDetailParams): string {
  const search = new URLSearchParams();
  append(search, 'warehouse', params.warehouse);
  append(search, 'owner', params.owner.join(','));
  append(search, 'page', params.page);
  append(search, 'pageSize', params.pageSize);
  return search.toString();
}

/** 详情互链：商品行带当前 warehouse，仓库行带当前 product。 */
export function productDetailHref(productCode: string, warehouseCode?: string, ownerCode?: string): string {
  const search = new URLSearchParams();
  if (warehouseCode) search.set('warehouse', warehouseCode);
  if (ownerCode) search.set('owner', ownerCode);
  const query = search.toString();
  return `/stock/products/${encodeURIComponent(productCode)}${query ? `?${query}` : ''}`;
}

export function warehouseDetailHref(warehouseCode: string, productCode?: string): string {
  const search = new URLSearchParams();
  if (productCode) {
    search.set('product', productCode);
    // P20 S10/N05：详情→流水/最近流水保留精确商品条件，不用模糊 LIKE 命中同码后缀。
    search.set('productCode', productCode);
  }
  const query = search.toString();
  return `/stock/warehouses/${encodeURIComponent(warehouseCode)}${query ? `?${query}` : ''}`;
}
