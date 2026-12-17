import {
  stockProductDetailQuerySchema,
  stockProductDetailSchema,
  stockMovementQuerySchema,
  stockMovementPageSchema,
  stockOverviewQuerySchema,
  stockOverviewSchema,
  stockPeekInputSchema,
  stockPeekSchema,
  stockWarehouseDetailQuerySchema,
  stockWarehouseDetailSchema,
} from '@wms/contracts';
import type { Operation } from '../../openapi.ts';

export const stockMovementOperations: Operation[] = [
  {
    method: 'post',
    path: '/stock/peek',
    channel: 'web',
    body: stockPeekInputSchema,
    response: stockPeekSchema,
    summary: '本页最多200个仓品，一条只读SQL取各自最近3条有效库存流水',
  },
  {
    method: 'get',
    path: '/stock/movements',
    channel: 'web',
    query: stockMovementQuerySchema,
    response: stockMovementPageSchema,
    summary:
      '库存流水只读分页；仓库/商品精确过滤，排除软删和非库存商品；P20（N05）：evidence 链接补 owner 与精确 owner/warehouse/product 参数（旧 warehouseCode/ownerCode 别名保留）',
  },
  {
    method: 'get',
    path: '/web/stock/overview',
    channel: 'web',
    query: stockOverviewQuerySchema,
    response: stockOverviewSchema,
    summary:
      '库存概览：同一只读快照返回总库存/待发/可发/库龄 KPI、每仓汇总与 Top 2 商品、最近 6 条变动、负库存/计划缺口/待确认提示；P20（N01）：库龄按仓库+货主+商品隔离，最近流水 evidence 补 owner 与精确参数',
  },
  {
    method: 'get',
    path: '/web/stock/warehouses/{code}',
    channel: 'web',
    query: stockWarehouseDetailQuerySchema,
    response: stockWarehouseDetailSchema,
    summary:
      '仓库库存详情：全仓 KPI/商品×货主行/当前页合计/库龄/最近变动（只读同快照）；P20（N01/N05）：库龄按仓库+货主+商品隔离；查询支持精确 productCode 与模糊 product 并存，最近流水应用商品筛选，evidence 链接补 owner 与精确参数',
  },
  {
    method: 'get',
    path: '/web/stock/products/{code}',
    channel: 'web',
    query: stockProductDetailQuerySchema,
    response: stockProductDetailSchema,
    summary:
      '商品库存详情：跨仓分布/件重桶明细/待发明细/最近流水（只读同快照，仅实桶）；P20（N01）：库龄按仓库+货主+商品隔离',
  },
];
