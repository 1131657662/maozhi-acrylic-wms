import {
  workListAddItemInputSchema,
  workListReadQuerySchema,
  workListRemoveQuerySchema,
  workListReplaceInputSchema,
  workListSaveInputSchema,
  workListSchema,
  workListSessionInputSchema,
  workListWriteResultSchema,
} from '@wms/contracts';
import type { Operation } from '../../openapi.ts';

export const workListOperations: Operation[] = [
  {
    method: 'get',
    path: '/outbound/{id}/work-list',
    summary:
      '读取当前作业清单：有效项、撤回/替换项与变更历史；加性 confirmed（同趟+同原行+唯一作业版本的有效确认实发，不匹配为 null）与 context（当前活动趟/最新作业次）；订单/会话辨识字段含仓库名称、车号、趟车号；三端共用，不扣库存',
    query: workListReadQuerySchema,
    response: workListSchema,
    channel: 'any',
  },
  {
    method: 'get',
    path: '/outbound/{id}/work-sessions/{sessionId}',
    summary: '按作业次读取清单快照（重开核对）',
    response: workListSchema,
    channel: 'any',
  },
  {
    method: 'post',
    path: '/outbound/{id}/work-sessions',
    summary:
      '新建或继续本次作业清单；newAttempt=true 结束当前次并开下一作业次；写前先按原 actor+scope+Idempotency-Key 重放（同键同正文返回原结果，同键不同正文 409 IDEMPOTENCY_CONFLICT 且 data=null）；无原记录才校验可选原趟 guard（expectedTripId+expectedTripVehicleNo 成对），不匹配 409 WORK_TRIP_CHANGED 且 data.idempotencyChecked=true（零写入），不带则旧调用兼容',
    body: workListSessionInputSchema,
    response: workListWriteResultSchema,
    channel: 'any',
    idempotent: true,
  },
  {
    method: 'post',
    path: '/outbound/{id}/work-sessions/{sessionId}/items',
    summary:
      '登记一个作业项（条码或具体件重+件数）；仅无条码 select 可带实际桶 bucket 并由服务端按 D3 重验写入实际来源；同 clientKey 不同正文 409 CLIENT_KEY_CONFLICT；重传原扫码 UUID 不复活；写前先按原幂等键重放/核对（同键同正文返回原结果，同键不同正文 409 IDEMPOTENCY_CONFLICT），无原记录才校验请求体顶层可选原趟 guard（expectedTripId+expectedTripVehicleNo 成对），不匹配 409 WORK_TRIP_CHANGED 且 data.idempotencyChecked=true、不写作业项',
    body: workListAddItemInputSchema,
    response: workListWriteResultSchema,
    channel: 'any',
    idempotent: true,
  },
  {
    method: 'delete',
    path: '/outbound/{id}/work-sessions/{sessionId}/items/{itemId}',
    summary:
      '撤回作业项并保留痕迹；链接的扫码记录同时写撤回人/时间；查询参数可选原趟 guard（expectedTripId+expectedTripVehicleNo 成对）；写前先按原幂等键重放/核对（同键同正文返回原结果，同键不同正文 409 IDEMPOTENCY_CONFLICT），无原记录才校验 guard，不匹配 409 WORK_TRIP_CHANGED 且 data.idempotencyChecked=true',
    query: workListRemoveQuerySchema,
    response: workListWriteResultSchema,
    channel: 'any',
    idempotent: true,
  },
  {
    method: 'post',
    path: '/outbound/{id}/work-sessions/{sessionId}/items/{itemId}/replace',
    summary:
      '换包：同一事务撤回原项并加入新项，保留替换关系；写前先按原幂等键重放/核对（同键同正文返回原结果，同键不同正文 409 IDEMPOTENCY_CONFLICT），无原记录才校验请求体顶层可选原趟 guard（expectedTripId+expectedTripVehicleNo 成对），不匹配 409 WORK_TRIP_CHANGED 且 data.idempotencyChecked=true',
    body: workListReplaceInputSchema,
    response: workListWriteResultSchema,
    channel: 'any',
    idempotent: true,
  },
  {
    method: 'post',
    path: '/outbound/{id}/work-sessions/{sessionId}/save',
    summary:
      '整单保存：版本不符 409，任一操作失败整次回滚，返回清单新版本；写前先按原幂等键重放/核对（同键同正文返回原结果，同键不同正文 409 IDEMPOTENCY_CONFLICT），无原记录才校验请求体顶层可选原趟 guard（expectedTripId+expectedTripVehicleNo 成对），不匹配 409 WORK_TRIP_CHANGED 且 data.idempotencyChecked=true',
    body: workListSaveInputSchema,
    response: workListWriteResultSchema,
    channel: 'any',
    idempotent: true,
  },
];
