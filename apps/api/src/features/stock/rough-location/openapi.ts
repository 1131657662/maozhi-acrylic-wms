import { roughLocationOptionsSchema, roughLocationResultSchema, updateRoughLocationSchema } from '@wms/contracts';
import { z } from 'zod';
import type { Operation } from '../../../openapi.ts';

export const roughLocationOperations: Operation[] = [
  {
    method: 'patch',
    path: '/stock/rough-location',
    summary:
      '更新库存行粗位置/包装特征（聚合层或完整桶键件重桶）：选填、可清空、可后补；不进库存键、不写流水、不改数量',
    body: updateRoughLocationSchema,
    response: roughLocationResultSchema,
    channel: 'web',
  },
  {
    method: 'get',
    path: '/stock/rough-locations/options',
    summary: '该仓已有区域/包装特征候选值（去重、≤200，不是主数据档案）',
    query: z.object({ warehouseCode: z.string().min(1).max(80) }),
    response: roughLocationOptionsSchema,
    channel: 'web',
  },
];
