import {
  createExceptionPackageSchema,
  exceptionPackageListSchema,
  exceptionPackageQuerySchema,
  exceptionPackageRowSchema,
  voidExceptionPackageSchema,
} from '@wms/contracts';
import type { Operation } from '../../openapi.ts';

export const exceptionPackageOperations: Operation[] = [
  {
    method: 'get',
    path: '/exception-packages',
    summary: '异常包台账分页：只记包数/原因/日期，不扫码/不绑包/不拦出库；默认本月、最新在前',
    query: exceptionPackageQuerySchema,
    response: exceptionPackageListSchema,
    channel: 'web',
  },
  {
    method: 'post',
    path: '/exception-packages',
    summary: '登记异常包：纯台账，不写库存/流水、不参与可用量与出库控制；原因为其他时备注必填',
    body: createExceptionPackageSchema,
    response: exceptionPackageRowSchema,
    channel: 'web',
    idempotent: true,
  },
  {
    method: 'post',
    path: '/exception-packages/{id}/void',
    summary: '作废异常包（管理员）：保留原行并记录作废原因/人/时间，不删除',
    body: voidExceptionPackageSchema,
    response: exceptionPackageRowSchema,
    channel: 'web',
    idempotent: true,
  },
];
