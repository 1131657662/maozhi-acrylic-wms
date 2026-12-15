import {
  createCycleCountSchema,
  cycleCountDueSchema,
  cycleCountLineSchema,
  cycleCountLineKeyQuerySchema,
  cycleCountLinesSchema,
  cycleCountListSchema,
  cycleCountPreviewSchema,
  cycleCountQuerySchema,
  cycleCountRowSchema,
  postCycleCountSchema,
  saveCycleBucketReadingSchema,
  saveCycleReadingSchema,
  voidCycleCountSchema,
} from '@wms/contracts';
import type { Operation } from '../../openapi.ts';

export const cycleCountOperations: Operation[] = [
  {
    method: 'get',
    path: '/cycle-counts',
    summary:
      '循环盘点分页：进行中/已完成/已作废，按周期与日期筛选；P19 filter=all|unrecorded|changed 按单据存在未盘行/差异行服务端分页前过滤（整单头部统计不变）',
    query: cycleCountQuerySchema,
    response: cycleCountListSchema,
    channel: 'web',
  },
  {
    method: 'get',
    path: '/cycle-counts/due',
    summary: '循环盘点到期提示：各启用仓库最近已完成单与下次到期日（只读，不进入工作台待办）',
    response: cycleCountDueSchema,
    channel: 'web',
  },
  {
    method: 'post',
    path: '/cycle-counts',
    summary:
      '新建循环盘点：聚合层按包/吨或件重桶层按完整桶键抽样；只暂停抽中的库存格，不锁全仓；不写 stocktake_windows',
    body: createCycleCountSchema,
    response: cycleCountRowSchema,
    channel: 'web',
    idempotent: true,
  },
  {
    method: 'get',
    path: '/cycle-counts/{id}',
    summary: '循环盘点摘要：周期/范围/层/进度/差异合计/锁定格数',
    response: cycleCountRowSchema,
    channel: 'web',
  },
  {
    method: 'get',
    path: '/cycle-counts/{id}/lines',
    summary:
      '循环盘点行（按层）：聚合层包/吨；件重桶层完整桶键与件数；P19 返回整单下一未盘定位 nextUnrecorded；weightSource 标识聚合层重量来源（历史 NULL=null）；filter 保持',
    query: cycleCountQuerySchema,
    response: cycleCountLinesSchema,
    channel: 'web',
  },
  {
    method: 'get',
    path: '/cycle-counts/{id}/lines/by-key',
    summary: '按完整行身份取循环盘点行（读数刷新用）：聚合层 2 键、件重桶层 5 键；只读',
    query: cycleCountLineKeyQuerySchema,
    response: cycleCountLineSchema,
    channel: 'web',
  },
  {
    method: 'put',
    path: '/cycle-counts/{id}/readings',
    summary:
      '聚合层单行实盘包/吨（版本校验及幂等；不改库存）；P19 可选 weightSource=estimated|manual（缺省 manual）；estimated 必须与服务端按快照公式（吨÷包×实盘包，四舍五入到100克）一致，否则 422 STOCKTAKE_WEIGHT_SOURCE_INVALID',
    body: saveCycleReadingSchema,
    response: cycleCountLineSchema,
    channel: 'web',
    idempotent: true,
  },
  {
    method: 'put',
    path: '/cycle-counts/{id}/bucket-readings',
    summary: '件重桶层逐桶实盘件数（完整桶键由快照决定；版本校验及幂等；不改库存）',
    body: saveCycleBucketReadingSchema,
    response: cycleCountLineSchema,
    channel: 'web',
    idempotent: true,
  },
  {
    method: 'get',
    path: '/cycle-counts/{id}/preview',
    summary: '循环盘点差异预览与阻断项；token 绑定读数版本/快照/水位/漂移',
    response: cycleCountPreviewSchema,
    channel: 'web',
  },
  {
    method: 'post',
    path: '/cycle-counts/{id}/post',
    summary:
      '循环盘点回写：聚合层只写差异行；件重桶层只改实桶件数与桶流水、聚合零变化；全事务释放库存格',
    body: postCycleCountSchema,
    response: cycleCountRowSchema,
    channel: 'web',
    idempotent: true,
  },
  {
    method: 'post',
    path: '/cycle-counts/{id}/void',
    summary: '作废循环盘点并释放库存格；不改库存、不写流水',
    body: voidCycleCountSchema,
    response: cycleCountRowSchema,
    channel: 'web',
    idempotent: true,
  },
];
