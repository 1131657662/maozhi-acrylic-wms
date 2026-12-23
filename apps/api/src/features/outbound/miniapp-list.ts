import { miniappOutboundListSchema } from '@wms/contracts';
import type { Database } from '../../db/mysql.ts';
import {
  loadMiniappFieldPresentationContext,
  projectHeaderFields,
} from '../miniapp/custom-field-projection.ts';
import type { listOrders } from './repository.ts';

type OutboundListResult = Awaited<ReturnType<typeof listOrders>>;

/**
 * GET /outbound 的 miniapp 专属响应投影。
 * 在 legacy 列表属性上补表头 active 字段、owner 关联字段与必返 matchedHeaderFields:[]（Phase 2a 不实现搜索命中）；
 * Web/PDA 仍走原 listSchema，不使用本投影。
 */
export async function projectMiniappOutboundList(
  db: Database,
  result: OutboundListResult,
): Promise<ReturnType<typeof miniappOutboundListSchema.parse>> {
  const context = await db.readSnapshot((tx) =>
    loadMiniappFieldPresentationContext(tx, {
      ownerCodes: result.items.map((item) => item.ownerCode ?? null),
    }),
  );
  const items = result.items.map((item) => {
    const base = { ...item } as Record<string, unknown>;
    delete base.lines;
    delete base.facts;
    delete base.digest;
    delete base.corrections;
    delete base.customFields;
    const header = projectHeaderFields(
      context,
      'outbound_header',
      item.customFields,
      item.ownerCode ?? null,
    );
    return {
      ...base,
      customFields: header.customFields,
      customFieldsByObject: header.customFieldsByObject,
      matchedHeaderFields: [],
    };
  });
  return miniappOutboundListSchema.parse({
    items,
    total: result.total,
    page: result.page,
    pageSize: result.pageSize,
    ...(result.counts ? { counts: result.counts } : {}),
  });
}
