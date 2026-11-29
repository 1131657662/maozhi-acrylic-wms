import { batchItemSchema, batchListQuerySchema, batchPageSchema, createBatchSchema, updateBatchSchema } from '@wms/contracts';
import type { Operation } from '../../openapi.ts';

/**
 * 批次主数据操作（P2-2）。挂在既有 /master 与 /master-data 前缀下，不新增顶层资源，
 * 也不涉及入库行/出库行的 batch_id、grade 或件重（那些属 P3-3）。
 */
export const batchOperations: Operation[] = [
  {
    method: 'get',
    path: '/batches',
    summary: '批次列表：按货主/商品品名或规格/批号/生产日期区间/状态筛选；默认只看启用货主',
    query: batchListQuerySchema,
    response: batchPageSchema,
    channel: 'web',
  },
  {
    method: 'get',
    path: '/batches/{id}',
    summary: '按批次 ID 读取批次（含停用），返回货主名称与商品品名/规格',
    response: batchItemSchema,
    channel: 'web',
  },
  {
    method: 'post',
    path: '/batches',
    summary: '新建批次：货主必须等于商品货主，批号同货主同商品唯一；可选幂等键重放返回原批次',
    body: createBatchSchema,
    response: batchItemSchema,
    channel: 'web',
    idempotent: true,
  },
  {
    method: 'patch',
    path: '/batches/{id}',
    summary: '修改批次批号/生产日期/产地/备注/启停；货主与商品不可改，停用不删除历史',
    body: updateBatchSchema,
    response: batchItemSchema,
    channel: 'web',
  },
];
