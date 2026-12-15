import {
  statementCoverageQuerySchema,
  statementCoverageSchema,
  statementDetailSchema,
  statementGenerateInputSchema,
  statementGenerateResponseSchema,
  statementListQuerySchema,
  statementListSchema,
  statementPrintInputSchema,
  statementPrintResultSchema,
} from '@wms/contracts';
import type { Operation } from '../../openapi.ts';

export const statementOperations: Operation[] = [
  {
    method: 'get',
    path: '/statements',
    channel: 'web',
    query: statementListQuerySchema,
    response: statementListSchema,
    summary: '货主月单列表：按业务月/货主/版本状态筛选；停用货主历史月单显式查询仍可返回',
  },
  {
    method: 'get',
    path: '/statements/coverage',
    channel: 'web',
    query: statementCoverageQuerySchema,
    response: statementCoverageSchema,
    summary:
      '对账单覆盖只读概览：启用货主数、本月有收发货主、已生成/待生成/最新零行月单；无月单不等于无收发，不生成、不写库',
  },
  {
    method: 'get',
    path: '/statements/{id}',
    channel: 'web',
    response: statementDetailSchema,
    summary: '月单版本详情：头、合计、参考期初/期末、事实/更正行、差额区与版本链',
  },
  {
    method: 'post',
    path: '/statements/generate',
    channel: 'web',
    idempotent: true,
    body: statementGenerateInputSchema,
    response: statementGenerateResponseSchema,
    summary: '生成原版/更正版月单：单货主、货主列表或本月有数据货主；更正版必须有原因且与上一版有差异',
  },
  {
    method: 'post',
    path: '/statements/{id}/print',
    channel: 'web',
    body: statementPrintInputSchema,
    response: statementPrintResultSchema,
    summary: '按该版本存储快照重印并记打印审计；不重算、不联当前主数据、不改月单',
  },
];
