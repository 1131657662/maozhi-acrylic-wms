import { miniappOutboundListSchema, type ListQuery } from '@wms/contracts';
import type { Database } from '../../db/mysql.ts';
import {
  loadMiniappFieldPresentationContext,
  projectHeaderFields,
  type MiniappActiveFieldDefinition,
} from '../miniapp/custom-field-projection.ts';
import {
  buildIndexFieldClauses,
  buildMiniappSearchNotice,
  collectMatchedFields,
  indexRowsForObject,
  loadMiniappIndexRows,
  loadMiniappSearchRuntime,
  normalizeMiniappSearchNeedle,
  succeededDefinitionsFor,
  type MiniappMatchedFieldValue,
  type MiniappSearchNoticeValue,
  type MiniappSearchRuntime,
} from '../miniapp/custom-field-search.ts';
import { storedCustomFields } from '../custom-fields/values.ts';
import { listOrders, type ListOrdersOptions } from './repository.ts';

type OutboundListResult = Awaited<ReturnType<typeof listOrders>>;

export interface OutboundHeaderSearchState {
  needle: string;
  runtime: MiniappSearchRuntime;
  headerDefinitions: MiniappActiveFieldDefinition[];
  notice?: MiniappSearchNoticeValue;
  matchedHeaderById: Map<string, MiniappMatchedFieldValue[]>;
}

/**
 * Phase 2b：/outbound 的 miniapp 专属列表/搜索。
 * - 仅 miniapp channel（controller 已隔离）进入；
 * - query.search 非空时额外匹配 outbound_header 自定义字段（active+searchable+回填 succeeded），
 *   与既有固定表头字段 OR；counts/COUNT/分页/同车数共享同一 WHERE；
 * - 不搜行/商品/batch/owner 关联字段，不返回 matchedLines；
 * - Web/PDA 不调用本函数，旧 listOrders 无 options 时行为逐字不变。
 */
export async function listOrdersForMiniapp(
  db: Database,
  query: ListQuery,
): Promise<ReturnType<typeof miniappOutboundListSchema.parse>> {
  let searchState: OutboundHeaderSearchState | null = null;
  const hooks: ListOrdersOptions = {
    extendSearch: async (tx) => {
      const needle = normalizeMiniappSearchNeedle(query.search);
      if (!needle) return null;
      const context = await loadMiniappFieldPresentationContext(tx, {});
      const runtime = await loadMiniappSearchRuntime(tx, context);
      const headerDefinitions = succeededDefinitionsFor(context, runtime, 'outbound_header');
      const notice = buildMiniappSearchNotice(context, runtime, {
        objectTypes: ['outbound_header'],
        ownerCodesInScope: [],
      });
      searchState = {
        needle,
        runtime,
        headerDefinitions,
        notice,
        matchedHeaderById: new Map<string, MiniappMatchedFieldValue[]>(),
      };
      const clause = buildIndexFieldClauses(headerDefinitions, needle);
      if (!clause) return null;
      return {
        sql: `EXISTS (SELECT 1 FROM custom_field_index ci WHERE ci.object_type='outbound_header' AND ci.object_id=outbound_orders.id AND ${clause.sql})`,
        values: clause.values,
      };
    },
    afterPage: async (tx, items) => {
      if (!searchState || !items.length) return;
      const state = searchState;
      const indexRows = await loadMiniappIndexRows(tx, state.runtime, {
        outbound_header: items.map((item) => item.id),
      });
      state.matchedHeaderById = new Map(
        items.map((item) => [
          item.id,
          collectMatchedFields(
            [
              {
                objectType: 'outbound_header',
                definitions: state.headerDefinitions,
                indexRows: indexRowsForObject(indexRows, 'outbound_header', item.id),
                actualValues: storedCustomFields(item.customFields),
              },
            ],
            state.needle,
          ),
        ]),
      );
    },
  };
  const result = await listOrders(db, query, hooks);
  return projectMiniappOutboundList(db, result, searchState ?? undefined);
}

/**
 * GET /outbound 的 miniapp 响应投影。
 * 在 legacy 列表属性上补表头 active 字段、owner 关联字段与 matchedHeaderFields（固定字段命中为 []）。
 */
export async function projectMiniappOutboundList(
  db: Database,
  result: OutboundListResult,
  search?: OutboundHeaderSearchState,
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
      matchedHeaderFields: search?.matchedHeaderById.get(item.id) ?? [],
    };
  });
  return miniappOutboundListSchema.parse({
    items,
    total: result.total,
    page: result.page,
    pageSize: result.pageSize,
    ...(result.counts ? { counts: result.counts } : {}),
    ...(search?.notice ? { searchNotice: search.notice } : {}),
  });
}
