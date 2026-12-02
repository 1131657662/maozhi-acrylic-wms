import { stockBucketListSchema, stockBucketQuerySchema } from '@wms/contracts';
import type { Operation } from '../../openapi.ts';

export const stockBucketOperations: Operation[] = [
  {
    method: 'get',
    path: '/stock/buckets',
    channel: 'web',
    query: stockBucketQuerySchema,
    response: stockBucketListSchema,
    summary:
      '件重桶只读列表（is_shadow=0）：仓/货主/商品/批号/等级/具体件重与件数、折重；无批号/无等级按空值展示',
  },
];
