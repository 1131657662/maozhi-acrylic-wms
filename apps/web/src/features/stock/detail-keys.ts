import { createQueryKeys } from '@lukemorales/query-key-factory';
import { stockProductDetailSchema, stockWarehouseDetailSchema } from '@wms/contracts';
import { request } from '../../api/client';
import {
  productDetailSearch,
  warehouseDetailSearch,
  type ProductDetailParams,
  type WarehouseDetailParams,
} from './detail-params';

/** P6-5 两个只读详情：一个对象页只发一个汇总请求，KPI 与表格共用同一份数据。 */
export const stockDetailKeys = createQueryKeys('stock-detail', {
  warehouse: (code: string, params: WarehouseDetailParams) => ({
    queryKey: [code, params],
    queryFn: () =>
      request(
        `/web/stock/warehouses/${encodeURIComponent(code)}?${warehouseDetailSearch(params)}`,
        stockWarehouseDetailSchema,
      ),
  }),
  product: (code: string, params: ProductDetailParams) => ({
    queryKey: [code, params],
    queryFn: () =>
      request(
        `/web/stock/products/${encodeURIComponent(code)}?${productDetailSearch(params)}`,
        stockProductDetailSchema,
      ),
  }),
});
