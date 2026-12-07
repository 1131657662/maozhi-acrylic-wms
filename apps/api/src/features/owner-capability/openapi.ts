import { z } from 'zod';
import {
  ownerCapabilityEffectiveQuerySchema,
  ownerCapabilityEffectiveSchema,
  ownerCapabilityOverviewSchema,
  ownerCapabilityQuerySchema,
  ownerCapabilitySaveInputSchema,
  ownerCapabilitySaveResultSchema,
  ownerCapabilityVersionPageSchema,
  ownerCapabilityVersionSchema,
} from '@wms/contracts';
import type { Operation } from '../../openapi.ts';

export const ownerCapabilityOperations: Operation[] = [
  {
    method: 'get',
    path: '/owners/{code}/capability',
    summary: '货主作业设置当前生效版本与历史数量；读取需登录态',
    response: ownerCapabilityOverviewSchema,
    channel: 'web',
  },
  {
    method: 'get',
    path: '/owners/{code}/capability/versions',
    summary: '货主作业设置历史版本（不可变，按版本号倒序）',
    query: ownerCapabilityQuerySchema,
    response: ownerCapabilityVersionPageSchema,
    channel: 'web',
  },
  {
    method: 'get',
    path: '/owners/{code}/capability/versions/{versionId}',
    summary: '指定作业设置版本完整配置（只读）',
    response: ownerCapabilityVersionSchema,
    channel: 'web',
  },
  {
    method: 'get',
    path: '/owners/{code}/capability/effective',
    summary: '按货主有效配置解析字段/搜索/计量/现场/目录；可带 productId 解析商品覆盖',
    query: ownerCapabilityEffectiveQuerySchema,
    response: ownerCapabilityEffectiveSchema,
    channel: 'web',
  },
  {
    method: 'post',
    path: '/owners/{code}/capability/versions',
    summary: '保存并生效新版本（admin；baseRevision CAS + 幂等键）',
    body: ownerCapabilitySaveInputSchema,
    response: ownerCapabilitySaveResultSchema,
    channel: 'web',
    idempotent: true,
    errorData: z.object({
      issues: z.array(z.object({ path: z.string(), reason: z.string() })),
    }),
  },
];
