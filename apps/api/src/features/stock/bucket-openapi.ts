import { z } from 'zod';
import {
  STOCK_ROW_SCOPE_MAX_LENGTH,
  bucketAdjustmentResultSchema,
  bucketAdjustmentSchema,
  stockBucketListSchema,
  stockBucketQuerySchema,
} from '@wms/contracts';
import type { Operation } from '../../openapi.ts';

/** P25 §3.5.6 / T7A R-05：rowScope 在线上是单个 URL 编码 JSON 字符串查询参数，不是嵌套对象。 */
const rowScopeOpenApiExample = JSON.stringify({
  warehouseCode: 'DEMO-WH',
  ownerCode: 'DEMO-SUPPLIER',
  productCode: 'ACR-032',
  batchNo: null,
  grade: null,
  pieceWeightGrams: 300000,
});

/**
 * 仅供 OpenAPI 文档生成使用的 query schema：运行时路由仍用 `stockBucketQuerySchema` 严格解析 JSON。
 * 这里把 `rowScope` 的机器 schema 声明为 string（带约束/说明/示例），避免生成客户端或 “Try it out”
 * 按嵌套 object 序列化而被运行时 422 拒绝。
 */
const stockBucketOpenApiQuerySchema = stockBucketQuerySchema.extend({
  rowScope: z
    .string()
    .min(1)
    .max(STOCK_ROW_SCOPE_MAX_LENGTH)
    .optional()
    .meta({
      description:
        '单查询参数，值为 URL 编码后的严格 JSON 对象字符串（整段原始 JSON ≤2048 字符），不是嵌套查询对象；warehouseCode/ownerCode/productCode 必填精确（≤80），batchNo 可选（≤64）或 null，grade 可选（≤32）或 null，pieceWeightGrams 可选精确整数克（100..9999999999）；缺席=不限，批号/等级 null 仅匹配空值；未知键/非法 JSON/类型错误/空串/越界返回 422，不返回部分结果。',
      examples: [rowScopeOpenApiExample],
    }),
});

export const stockBucketOperations: Operation[] = [
  {
    method: 'get',
    path: '/stock/buckets',
    channel: 'web-miniapp',
    query: stockBucketOpenApiQuerySchema,
    response: stockBucketListSchema,
    summary:
      '件重桶只读列表（is_shadow=0）：仓/货主/商品/批号/等级/具体件重与件数、折重；无批号/无等级按空值展示；P25 可选 rowScope 为单查询参数（值为 URL 编码后的严格 JSON 对象字符串，非嵌套对象），按当前行精确范围过滤，total/summary/分页/排序同范围',
  },
  {
    method: 'post',
    path: '/stock/bucket-adjustments',
    channel: 'web',
    body: bucketAdjustmentSchema,
    response: bucketAdjustmentResultSchema,
    summary: '桶级手工调整：只调已有实桶件数，货主为桶键必需定位项；不跨货主/不新建桶键/不写聚合层',
    idempotent: true,
  },
];
