import {
  tripCancelInputSchema,
  tripDetailSchema,
  tripListSchema,
  tripSaveInputSchema,
  tripStartInputSchema,
  tripVehicleInputSchema,
} from '@wms/contracts';
import type { Operation } from '../../openapi.ts';

export const tripOperations: Operation[] = [
  {
    method: 'get',
    path: '/outbound/{id}/trips',
    summary: '本单全部趟次与当前趟；确认前只读作业结果，不写库存',
    response: tripListSchema,
    channel: 'web',
  },
  {
    method: 'post',
    path: '/outbound/{id}/trips',
    summary: '开始下一趟；同一单同一时刻只允许一个活动趟',
    body: tripStartInputSchema,
    response: tripListSchema,
    channel: 'web',
    idempotent: true,
  },
  {
    method: 'get',
    path: '/outbound/{id}/trips/{tripId}',
    summary: '读取单趟草稿与已记合计；不写库存',
    response: tripDetailSchema,
    channel: 'web',
  },
  {
    method: 'patch',
    path: '/outbound/{id}/trips/{tripId}',
    summary: '保存本趟逐行实发草稿或整趟待补重量；不写库存',
    body: tripSaveInputSchema,
    response: tripDetailSchema,
    channel: 'web',
    idempotent: true,
  },
  {
    method: 'post',
    path: '/outbound/{id}/trips/{tripId}/cancel',
    summary: '空车取消本趟并保留原因；有装车记录/待归行时拒绝',
    body: tripCancelInputSchema,
    response: tripListSchema,
    channel: 'web',
    idempotent: true,
  },
  {
    method: 'post',
    path: '/outbound/{id}/trips/{tripId}/vehicle',
    summary: '空车换车；保留旧车号与换车记录',
    body: tripVehicleInputSchema,
    response: tripDetailSchema,
    channel: 'web',
    idempotent: true,
  },
];
