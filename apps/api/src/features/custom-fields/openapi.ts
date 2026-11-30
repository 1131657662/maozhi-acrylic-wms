import {
  createCustomFieldSchema,
  customFieldBackfillJobSchema,
  customFieldIndexStatusQuerySchema,
  customFieldItemSchema,
  customFieldListQuerySchema,
  customFieldPageSchema,
  customFieldSearchFieldSchema,
  updateCustomFieldSchema,
} from '@wms/contracts';
import { z } from 'zod';
import { customFieldExportQuerySchema } from './export.ts';
import type { Operation } from '../../openapi.ts';

/**
 * 自定义字段定义操作（P2-3）与搜索索引（P2-5）。挂在既有 /master 前缀下，不新增顶层资源；
 * 只有定义 CRUD（无 DELETE）与索引回填状态/重试，不涉及库存、流水或单据状态。
 */
export const customFieldOperations: Operation[] = [
  {
    method: 'get',
    path: '/custom-fields',
    summary: '自定义字段定义列表：按 7 类对象/数据类型/状态/标签或字段键筛选；默认按对象类型与排序',
    query: customFieldListQuerySchema,
    response: customFieldPageSchema,
    channel: 'web',
  },
  {
    method: 'get',
    path: '/custom-fields/export',
    summary: '导出字段清单 CSV：与列表筛选一致，中文表头/标签，不含内部 UUID/字段键',
    query: customFieldExportQuerySchema,
    response: z.string(),
    responseMedia: 'text/csv',
    channel: 'web',
  },
  {
    method: 'get',
    path: '/custom-fields/index-status',
    summary: '可搜索字段与索引回填状态：回填中/失败的字段不参与筛选，带进度与失败原因',
    query: customFieldIndexStatusQuerySchema,
    response: z.array(customFieldSearchFieldSchema),
    channel: 'web',
  },
  {
    method: 'post',
    path: '/custom-fields/{id}/backfill',
    summary: '重试索引回填：字段必须仍可搜索；正在回填时 409，完成后返回任务状态',
    response: customFieldBackfillJobSchema,
    channel: 'web',
  },
  {
    method: 'get',
    path: '/custom-fields/{id}',
    summary: '按 ID 读取自定义字段定义（含停用）；只返回定义，不含字段值',
    response: customFieldItemSchema,
    channel: 'web',
  },
  {
    method: 'post',
    path: '/custom-fields',
    summary: '新增字段定义：字段键同对象唯一；单位/小数位仅数字；下拉至少 1 项',
    body: createCustomFieldSchema,
    response: customFieldItemSchema,
    channel: 'web',
  },
  {
    method: 'patch',
    path: '/custom-fields/{id}',
    summary: '修改字段定义/启停：对象类型、字段键、数据类型创建后不可改；停用不删除历史',
    body: updateCustomFieldSchema,
    response: customFieldItemSchema,
    channel: 'web',
  },
];
