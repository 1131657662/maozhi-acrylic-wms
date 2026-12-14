import { createQueryKeys } from '@lukemorales/query-key-factory';
import {
  sourceStockSchema,
  sourceJournalSchema,
  stockDisplayPlanResponseSchema,
  stockDisplayPlanSaveResultSchema,
  webStockImageResultSchema,
  webStockQueryListSchema,
  type StockDisplayPlanConfig,
} from '@wms/contracts';
import { request } from '../../api/client';
import type { ListParams } from '../web-lists/keys';

export const stockKeys = createQueryKeys('stock-source', {
  view: (source: 'inventory') => ({
    queryKey: [source],
    queryFn: async () => {
      const result = await request(`/stock/by-source?scope=${source}`, sourceStockSchema);
      if (result.source !== source) throw new Error('库存来源不匹配，已停止展示，请重试');
      return result;
    },
  }),
  journal: (source: 'inventory') => ({
    queryKey: [source],
    queryFn: async () => {
      const result = await request(`/stock/by-source/journal?scope=${source}&limit=20`, sourceJournalSchema);
      if (result.source !== source) throw new Error('流水来源不匹配，已停止展示，请重试');
      return result.items;
    },
  }),
});

/**
 * P17：库存查询结果使用 `webStockQueryListSchema`（基础行/摘要 + 视图/分行/缺口/业务编码扩展）。
 * 键前缀沿用 `web-lists`，使调整/粗位置/导入等写后失效（`webListKeys._def`）仍能刷新本页。
 */
export function stockListQuery(params: ListParams) {
  return {
    queryKey: ['web-lists', 'stock', params],
    queryFn: () =>
      request(
        `/web/lists/stock?${new URLSearchParams(params)}`,
        webStockQueryListSchema.refine((data) => data.source === (params.scope ?? params.source)),
      ),
  };
}

/** P19：客户图只读数据（单货主、全量分组、字段权限裁剪）；前端只做 Canvas 渲染。 */
export function stockImageQuery(params: ListParams) {
  return {
    queryKey: ['stock-customer-image', params],
    queryFn: () => request(`/web/stock/customer-image?${new URLSearchParams(params)}`, webStockImageResultSchema),
  };
}

/** P19：通用显示方案 + 可选货主有效方案（公共方案读接口，登录可读）。 */
export function stockDisplayPlanQuery(ownerCode?: string) {
  const search = ownerCode ? `?ownerCode=${encodeURIComponent(ownerCode)}` : '';
  return {
    queryKey: ['stock-display-plan', ownerCode ?? ''],
    queryFn: () => request(`/stock/display-plan${search}`, stockDisplayPlanResponseSchema),
  };
}

/** P19：管理员保存通用显示方案（operator 被服务端 403 拒绝；仓管员只做本页临时调整）。 */
export function saveStockDisplayPlan(input: {
  config: StockDisplayPlanConfig;
  baseRevision: number;
  note?: string | null;
  idempotencyKey: string;
}) {
  return request('/stock/display-plan', stockDisplayPlanSaveResultSchema, {
    method: 'PUT',
    headers: { 'Idempotency-Key': input.idempotencyKey },
    body: JSON.stringify({ config: input.config, baseRevision: input.baseRevision, note: input.note ?? null }),
  });
}
