import {
  accountingPeriodDetailSchema,
  accountingPeriodListQuerySchema,
  accountingPeriodListSchema,
  accountingPeriodReopenInputSchema,
} from '@wms/contracts';
import type { Operation } from '../../openapi.ts';

export const accountingPeriodOperations: Operation[] = [
  {
    method: 'get',
    path: '/accounting-periods',
    channel: 'web',
    query: accountingPeriodListQuerySchema,
    response: accountingPeriodListSchema,
    summary: '会计期间列表：当前月与最近月份状态、关账版本、待入账（阻断）与余量待提（提示）计数',
  },
  {
    method: 'get',
    path: '/accounting-periods/current',
    channel: 'web',
    response: accountingPeriodDetailSchema,
    summary: '上海当前月的期间状态、unposted/carryover 明细与快照摘要',
  },
  {
    method: 'get',
    path: '/accounting-periods/{period}',
    channel: 'web',
    response: accountingPeriodDetailSchema,
    summary: '单月状态、unposted 四类明细、carryover 提示与全部关账快照版本摘要',
  },
  {
    method: 'post',
    path: '/accounting-periods/{period}/close',
    channel: 'web',
    idempotent: true,
    response: accountingPeriodDetailSchema,
    summary: '关账：仅 unposted.total>0 返回 422 分类明细；carryover 只提示不阻断；成功生成按仓/货主/商品包吨快照与审计',
  },
  {
    method: 'post',
    path: '/accounting-periods/{period}/reopen',
    channel: 'web',
    idempotent: true,
    body: accountingPeriodReopenInputSchema,
    response: accountingPeriodDetailSchema,
    summary: '重开：原因必填且二次确认；保留历史快照与版本（重述证据），写 open 与审计',
  },
];
