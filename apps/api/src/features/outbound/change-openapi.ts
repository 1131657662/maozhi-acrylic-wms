import {
  endPendingInputSchema,
  endPendingResultSchema,
  pendingItemAssignSchema,
  pendingItemInputSchema,
  pendingItemListSchema,
  pendingItemRevokeSchema,
  pendingItemSchema,
  planChangeInputSchema,
  planChangeResultSchema,
} from '@wms/contracts';
import type { Operation } from '../../openapi.ts';

export const outboundChangeOperations: Operation[] = [
  {
    method: 'post',
    path: '/outbound/{id}/plan-changes',
    summary: '一次保存取消余量/新增规格/加量减量；保留原行与已确认趟次，不写库存',
    body: planChangeInputSchema,
    response: planChangeResultSchema,
    channel: 'web',
    idempotent: true,
  },
  {
    method: 'post',
    path: '/outbound/{id}/lines/{lineId}/end-pending',
    summary: '结束指定行待发并记录取消量/原因/人/时间；不写库存，最后一行需整单短关',
    body: endPendingInputSchema,
    response: endPendingResultSchema,
    channel: 'web',
    idempotent: true,
  },
  {
    method: 'get',
    path: '/outbound/{id}/trips/{tripId}/pending-items',
    summary:
      '本趟 006 待归行与按商品小计；只读，不写库存。tripId 可为 active（按当前活动趟解析）；Web 与 pda/miniapp 在线渠道可读',
    response: pendingItemListSchema,
    channel: 'any',
  },
  {
    method: 'post',
    path: '/outbound/{id}/trips/{tripId}/pending-items',
    summary:
      '登记未进正式计划的临时规格实物（006 待归行/待对应计划行）；完整码必须属于当前货主有效目标商品；不写库存、不直接成为有效发货。tripId 可为 active；Web 与 pda/miniapp 在线渠道可写',
    body: pendingItemInputSchema,
    response: pendingItemSchema,
    channel: 'any',
    idempotent: true,
  },
  {
    method: 'post',
    path: '/outbound/{id}/trips/{tripId}/pending-items/{itemId}/assign',
    summary: '把待归行归入正式计划行；保留原来源与撤回痕迹',
    body: pendingItemAssignSchema,
    response: pendingItemSchema,
    channel: 'web',
    idempotent: true,
  },
  {
    method: 'post',
    path: '/outbound/{id}/trips/{tripId}/pending-items/{itemId}/revoke',
    summary: '撤回待归行并保留原因；未归行不得确认',
    body: pendingItemRevokeSchema,
    response: pendingItemSchema,
    channel: 'web',
    idempotent: true,
  },
];
