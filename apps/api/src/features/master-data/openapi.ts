import { z } from 'zod';
import {
  masterListQuerySchema,
  masterPageSchema,
  masterItemSchema,
  masterCreateSchema,
  masterCatalogSchema,
  updateMasterItemSchema,
  partyOwnerSchema,
  contactSchema,
  contactListSchema,
  createContactSchema,
  updateContactSchema,
  vehicleSchema,
  vehiclePageSchema,
  vehicleListQuerySchema,
  createVehicleSchema,
  updateVehicleSchema,
  masterSearchQuerySchema,
  masterSearchResultSchema,
  masterSummarySchema,
  masterReferenceSummarySchema,
} from '@wms/contracts';
import type { Operation } from '../../openapi.ts';
import { batchOperations } from '../batches/openapi.ts';
import { customFieldOperations } from '../custom-fields/openapi.ts';
import { masterImportOperations } from './import/openapi.ts';
import { ownerCapabilityOperations } from '../owner-capability/openapi.ts';
import { masterOptionOperations } from './options/openapi.ts';

const routes: Operation[] = [
  ...ownerCapabilityOperations,
  ...masterOptionOperations,
  {
    method: 'get',
    path: '/summary',
    summary:
      '基础资料页签计数与数据质量（单请求，只读）：6 类启用/停用数 + 质量计数，失败不阻断列表；计数为全档案范围（含停用商品/停用货主商品，商品默认列表只含启用货主）；duplicateNamesBy 按客户/货主/仓库分项且三项之和等于 duplicateNames（P23-09 K4，可选增量）',
    response: masterSummarySchema,
    channel: 'web',
  },
  {
    method: 'get',
    path: '/search',
    summary:
      '跨资料搜索（名称/编码/联系人）：6 类分组返回，total 为总命中、items 每组 ≤limit（默认 5、最大 20）；货主/商品不返回内部编码；K3 可选增量 model（商品规格）、externalCode（可显示的外部编码）、ref（仅程序定位的稳定引用：商品为 product_id、其他为编码；车辆无业务编码不返回 ref；不展示、不导出、不进 DOM/日志/错误提示）',
    query: masterSearchQuerySchema,
    response: masterSearchResultSchema,
    channel: 'web',
  },
  {
    method: 'get',
    path: '/{catalog}/export',
    summary:
      '导出当前筛选全部命中为 CSV（UTF-8 BOM、中文表头、货主不含编码、≤20,000 行，超出 422 EXPORT_TOO_LARGE）；筛选条件与列表同一谓词/同一 422（含货主作业设置的可筛选校验），page/pageSize 不生效，不改为所见列；vehicle 导出兼容 match=exact',
    query: masterListQuerySchema,
    response: z.string(),
    responseMedia: 'text/csv',
    channel: 'web',
  },
  {
    method: 'get',
    path: '/{catalog}/{code}/references',
    summary: '停用前引用摘要（只读）：进行中单据清单 + 商品数 + 库存包吨/桶件数；不替代停用 422',
    response: masterReferenceSummarySchema,
    channel: 'web',
  },
  {
    method: 'get',
    path: '/exports/products',
    summary: '商品 CSV：按货主作业设置只含可见且可导出字段，name 必含，公式注入防护',
    query: z.object({ ownerCode: z.string().max(80).optional() }),
    response: z.string(),
    responseMedia: 'text/csv',
    channel: 'web',
  },
  {
    method: 'get',
    path: '/{catalog}',
    summary:
      '分页搜索资料；q优先、keyword兼容；商品/客户/货主支持持久化拼音检索；scope=inventory仅库存资格商品；商品 categoryCode 为精确编码匹配（P23-05），商品列表按档案时间倒序；customers/owners 的 contact 为“默认启用优先、否则最早启用”',
    query: masterListQuerySchema,
    response: masterPageSchema,
    channel: 'web',
  },
  {
    method: 'get',
    path: '/{catalog}/{code}',
    summary: '按编码读取资料，含停用项',
    response: masterItemSchema,
    channel: 'web',
  },
  ...masterCatalogSchema.options.map((catalog): Operation => ({
    method: 'post',
    path: `/${catalog}`,
    summary: '新建资料；客户/货主/仓库禁止传编码，由系统生成；商品按货主+品名+规格建 SKU（code 为内部别名，可省略）；分类手工编码。可选幂等键重放返回原资料',
    body: masterCreateSchema(catalog),
    response: masterItemSchema,
    channel: 'web',
  })),
  {
    method: 'patch',
    path: '/{catalog}/{code}',
    summary: '更新资料；停用检查四类进行中引用，422 data.references返回单号',
    body: updateMasterItemSchema,
    response: masterItemSchema,
    channel: 'web',
  },
  {
    method: 'get',
    path: '/contacts',
    summary: '客户/货主收送货档案与默认建议',
    query: partyOwnerSchema,
    response: contactListSchema,
    channel: 'web',
  },
  {
    method: 'post',
    path: '/contacts',
    summary: '新增指定往来单位档案；可选 Idempotency-Key，同键同内容返回首次结果，不重复建档',
    body: createContactSchema,
    response: contactSchema,
    channel: 'web',
  },
  {
    method: 'patch',
    path: '/contacts/{id}',
    summary: '修改档案；停用同时清除默认，不改历史快照',
    body: updateContactSchema,
    response: contactSchema,
    channel: 'web',
  },
  {
    method: 'delete',
    path: '/contacts/{id}',
    summary: '仅删除非默认且从未被引用的档案',
    response: z.null(),
    channel: 'web',
  },
  {
    method: 'put',
    path: '/contacts/{id}/default',
    summary: '同归属启用档案设默认，事务中替换唯一默认',
    body: z.strictObject({}),
    response: contactSchema,
    channel: 'web',
  },
  {
    method: 'get',
    path: '/vehicles',
    summary: '按归一化车牌分页查询车辆',
    query: vehicleListQuerySchema,
    response: vehiclePageSchema,
    channel: 'web',
  },
  { method: 'get', path: '/vehicles/{id}', summary: '读取车辆档案', response: vehicleSchema, channel: 'web' },
  {
    method: 'post',
    path: '/vehicles',
    summary: '手工建档；归一化车牌唯一；可选 Idempotency-Key，同键同内容返回首次结果',
    body: createVehicleSchema,
    response: vehicleSchema,
    channel: 'web',
  },
  {
    method: 'patch',
    path: '/vehicles/{id}',
    summary: '修改司机、电话、备注及启停；不改历史单据车牌',
    body: updateVehicleSchema,
    response: vehicleSchema,
    channel: 'web',
  },
];
export const masterOperations = ['/master', '/master-data'].flatMap((prefix) =>
  [...routes, ...batchOperations, ...customFieldOperations, ...masterImportOperations].map((route) => ({
    ...route,
    path: prefix + route.path,
  })),
);
