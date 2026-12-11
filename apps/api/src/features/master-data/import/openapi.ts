import { z } from 'zod';
import { masterImportConfirmSchema, masterImportPreviewSchema } from '@wms/contracts';
import type { Operation } from '../../../openapi.ts';

export const masterImportOperations: Operation[] = [
  {
    method: 'get',
    path: '/import/{kind}/template',
    summary:
      '下载基础资料导入模板 XLSX（商品/批次/分类/仓库/客户/货主/车辆）：核心列 + 启用自定义字段列 + 填表说明，不含 UUID/货主编码',
    response: z.string(),
    channel: 'web',
    responseMedia: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  },
  {
    method: 'post',
    path: '/import/{kind}/preview',
    summary:
      '导入预览：解析 .xlsx/.csv、表头与逐行校验并暂存，返回逐行中文结论（ready/skip/error）；不创建档案、不写库存',
    query: z.object({ fileName: z.string().min(1).max(255) }),
    response: masterImportPreviewSchema,
    channel: 'web',
    rawBody: true,
  },
  {
    method: 'post',
    path: '/import/{kind}/{jobId}/confirm',
    summary:
      '确认导入：单事务落库预览通过行（只新增基础资料），重复键按跳过、错误行不落库；重复确认返回首次结果',
    body: z.strictObject({}),
    response: masterImportConfirmSchema,
    channel: 'web',
  },
];
