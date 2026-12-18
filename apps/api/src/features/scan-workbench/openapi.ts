import { z } from 'zod';
import {
  scanCandidatesSchema,
  scanCandidateQuerySchema,
  scanCandidateCheckInputSchema,
  scanCandidateCheckResultSchema,
  scanRecordInputSchema,
  scanRecordResultSchema,
  scanBatchInputSchema,
  scanBatchResultSchema,
  scanSummarySchema,
} from '@wms/contracts';
import type { Operation } from '../../openapi.ts';

export const scanWorkbenchOperations: Operation[] = [
  {
    method: 'get',
    path: '/outbound/{id}/scan-candidates',
    summary:
      '本单选中行商品的有效候选（仅当前货主当前已发布目录已映射且目标有效的条码），片段至少四位；同品多行需带 lineId，未映射不再人工归行',
    query: scanCandidateQuerySchema,
    response: scanCandidatesSchema,
    channel: 'web',
  },
  {
    method: 'post',
    path: '/outbound/{id}/scan-candidates/check',
    summary:
      '批量候选校验：每批至多 100 条，逐条返回可计入性与原因（未映射/歧义/目标失效/跨货主不成功），不写库；同品多行需带 lineId',
    body: scanCandidateCheckInputSchema,
    response: scanCandidateCheckResultSchema,
    channel: 'web',
  },
  {
    method: 'get',
    path: '/outbound/{id}/scan-summary',
    summary: '未撤销清点记录的计划、已录、差额及商品汇总；待核对事实单列 pendingReview 且不计入 recorded',
    response: scanSummarySchema,
    channel: 'web',
  },
  {
    method: 'post',
    path: '/outbound/{id}/scan-records',
    summary:
      '按当前货主当前目录有效映射与本单选中有效计划行计入清点记录，不扣库存；未映射/歧义/错商品/跨货主/同品多行缺 lineId 拒绝',
    body: scanRecordInputSchema,
    response: scanRecordResultSchema,
    channel: 'web',
    idempotent: true,
  },
  {
    method: 'post',
    path: '/outbound/{id}/scan-records/batch',
    summary: '逐条独立提交，允许同批多商品与部分成功',
    body: scanBatchInputSchema,
    response: scanBatchResultSchema,
    channel: 'web',
    idempotent: true,
  },
  {
    method: 'delete',
    path: '/outbound/{id}/scan-records/{recordId}',
    summary: '仅未确认时撤销；保留原始证据',
    response: z.object({ recordId: z.string(), revoked: z.literal(true) }),
    channel: 'web',
    idempotent: true,
  },
];
