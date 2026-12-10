import {
  reportQuerySchema,
  reportTurnoverQuerySchema,
  reportAgingQuerySchema,
  reportStockSummaryQuerySchema,
  reportCountVarianceQuerySchema,
  stockJournalReportQuerySchema,
  type ExportKind,
} from '@wms/contracts';
import type { z } from 'zod';
import type { Database } from '../../db/mysql.ts';
import { replayReportModel } from '../reports/snapshot.ts';
import { pageResult } from '../web-lists/query.ts';
import type { ReportExportModel } from '../reports/export-model.ts';
import type { ExportBatch } from './read.ts';

function querySchemaOf(kind: ExportKind): z.ZodType<Record<string, unknown>> {
  if (kind === 'report-aging') return reportAgingQuerySchema;
  if (kind === 'report-turnover') return reportTurnoverQuerySchema;
  if (kind === 'report-stock-summary') return reportStockSummaryQuerySchema;
  if (kind === 'report-count-variance') return reportCountVarianceQuerySchema;
  if (kind === 'stock-journal') return stockJournalReportQuerySchema;
  return reportQuerySchema;
}

export function reportExportReplay(kind: ExportKind, input: Record<string, string>, token: string) {
  const query = querySchemaOf(kind).parse(input) as Record<string, unknown> & {
    page: number;
    pageSize: number;
  };
  let model: ReportExportModel | undefined;
  return async (db: Database, batch?: ExportBatch) => {
    model ??= await replayReportModel(db, { kind, query: query as { asOf?: string }, token });
    const paging = { ...query, page: batch ? 1 : query.page, pageSize: batch?.size ?? query.pageSize };
    const start = batch ? (batch.after?.position ?? 0) : (query.page - 1) * query.pageSize;
    const rows = model.rows.slice(start, start + paging.pageSize);
    const nextCursor = rows.length ? { keys: [], position: start + rows.length } : undefined;
    return {
      ...pageResult(rows, model.rows.length, paging as never),
      ...(model.report ? { report: model.report } : {}),
      ...model.view,
      viewToken: token,
      nextCursor,
    };
  };
}
