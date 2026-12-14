import {
  stockDisplayPlanQuerySchema,
  stockDisplayPlanResponseSchema,
  stockDisplayPlanSaveInputSchema,
  stockDisplayPlanSaveResultSchema,
} from '@wms/contracts';
import type { Operation } from '../../openapi.ts';

export const stockDisplayPlanOperations: Operation[] = [
  {
    method: 'get',
    path: '/stock/display-plan',
    summary:
      'P19 通用库存显示方案（只读）：返回通用方案（未保存时系统默认）+ 版本/ revision /更新人；可选 ownerCode 返回该货主有效方案（继承/覆盖、权限收紧后的 viewFields/shareFields、被权限收紧掉的字段）与仅当前允许字段目录（不含隐藏/内部键）；登录可读',
    query: stockDisplayPlanQuerySchema,
    response: stockDisplayPlanResponseSchema,
    channel: 'web',
  },
  {
    method: 'put',
    path: '/stock/display-plan',
    summary:
      'P19 保存通用显示方案（仅管理员，仓管员 403 DISPLAY_PLAN_FORBIDDEN）：config(viewFields[库存与对比共用]/shareFields[客户图]/groupMode/stockBasis/imageSplit) + baseRevision CAS + Idempotency-Key；字段必须存在且全局可用、客户图字段须可导出；与当前版本相同 422 DISPLAY_PLAN_UNCHANGED、过期 409 DISPLAY_PLAN_BASE_CHANGED；版本不可变、历史保留并写审计 stock.display_plan.save；不持久化仓管员临时调整',
    body: stockDisplayPlanSaveInputSchema,
    response: stockDisplayPlanSaveResultSchema,
    channel: 'web',
    idempotent: true,
  },
];
