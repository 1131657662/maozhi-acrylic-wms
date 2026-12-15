import { z } from 'zod';
import type { Database } from '../../db/mysql.ts';
import { ok } from '../../middleware/http.ts';
import type { RequestHandler } from 'express';
import {
  webInboundQuerySchema,
  webOutboundQuerySchema,
  webStockImageQuerySchema,
  webStockQuerySchema,
} from '@wms/contracts';
import { listWebInbound } from './inbound.ts';
import { listWebOutbound } from './outbound.ts';
import { listWebStock, readWebStockImage } from './stock.ts';
import { listWebStatuses } from './statuses.ts';
import { takeCustomFieldFilters } from '../custom-fields/filter.ts';

export function webListController(
  db: Database,
): Record<'inbound' | 'outbound' | 'stock' | 'stockImage' | 'statuses', RequestHandler> {
  return {
    inbound: async (req, res) => {
      // P2-5：先摘出 `cf.<fieldKey>=值`，其余参数仍按严格 schema 解析（未知参数照旧 422）。
      const { query, filters } = takeCustomFieldFilters(req.query);
      ok(
        res,
        await listWebInbound(
          db,
          { ...webInboundQuerySchema.parse(query), reuseSummary: true, ...(filters.length ? { customFieldFilters: filters } : {}) },
          String(res.locals.traceId),
        ),
      );
    },
    outbound: async (req, res) => {
      const { query, filters } = takeCustomFieldFilters(req.query);
      ok(
        res,
        await listWebOutbound(
          db,
          { ...webOutboundQuerySchema.parse(query), reuseSummary: true, ...(filters.length ? { customFieldFilters: filters } : {}) },
          String(res.locals.traceId),
        ),
      );
    },
    stock: async (req, res) => ok(res, await listWebStock(db, webStockQuerySchema.parse(req.query))),
    // P19：客户图只读数据（单货主、全量分组行、字段按有效权限裁剪；不生成图片/不写库）。
    stockImage: async (req, res) =>
      ok(res, await readWebStockImage(db, webStockImageQuerySchema.parse(req.query))),
    statuses: async (req, res) => {
      const kind = z.enum(['inbound', 'outbound']).parse(req.params.kind);
      ok(res, await listWebStatuses(db, kind));
    },
  };
}
