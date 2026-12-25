import {
  bucketAdjustmentResultSchema,
  bucketAdjustmentSchema,
  stockBucketListSchema,
  stockBucketQuerySchema,
} from '@wms/contracts';
import type { Operation } from '../../openapi.ts';

export const stockBucketOperations: Operation[] = [
  {
    method: 'get',
    path: '/stock/buckets',
    channel: 'web',
    query: stockBucketQuerySchema,
    response: stockBucketListSchema,
    summary:
      '件重桶只读列表（is_shadow=0）：仓/货主/商品/批号/等级/具体件重与件数、折重；无批号/无等级按空值展示；P25 可选 rowScope（严格 JSON 对象字符串）按当前行精确范围过滤，total/summary/分页/排序同范围',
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
