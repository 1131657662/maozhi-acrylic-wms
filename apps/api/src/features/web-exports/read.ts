import {
  webInboundQuerySchema,
  webOutboundQuerySchema,
  webStockQuerySchema,
  webAuditQuerySchema,
  type ExportKind,
  reportQuerySchema,
  reportTurnoverQuerySchema,
  reportAgingQuerySchema,
  reportStockSummaryQuerySchema,
  reportCountVarianceQuerySchema,
  stockJournalReportQuerySchema,
  type ReportMeta,
  type DerivedReportMeta,
  type ReportView,
} from '@wms/contracts';
import type { Database } from '../../db/mysql.ts';
import { listWebInbound } from '../web-lists/inbound.ts';
import { listWebOutbound } from '../web-lists/outbound.ts';
import { listWebStock } from '../web-lists/stock.ts';
import { listWebAudit } from '../web-lists/audit.ts';
import type { ExportSnapshot, ListReadQuery } from '../web-lists/query.ts';
import type { ExportCursor } from './keyset.ts';
import { reportReader } from '../reports/read.ts';
import { derivedReportReader } from '../reports/derived-read.ts';
import { stockSummaryReader } from '../reports/stock-summary.ts';
import { countVarianceReader } from '../reports/count-variance.ts';
import { journalReportReader } from '../web-lists/journal.ts';
import { reportExportReplay } from './report-replay.ts';
import { reportKindSchema } from '@wms/contracts';
import { takeCustomFieldFilters, type CustomFieldFilter } from '../custom-fields/filter.ts';

export interface ExportPage extends Partial<ReportView> {
  nextCursor?: ExportCursor;
  items: Record<string, unknown>[];
  total: number;
  viewToken: string;
  rowTokens?: Record<string, string>;
  subtotal?: { packages: number; weightGrams: number };
  matchedTotals?: { documentCount: number; lineCount: number; packages: number; weightGrams: number };
  report?: ReportMeta | DerivedReportMeta;
}
export interface ExportBatch {
  after?: ExportCursor;
  size: number;
  snapshot: ExportSnapshot;
}
export function exportReader(
  kind: ExportKind,
  input: Record<string, string>,
  viewToken?: string,
): (db: Database, batch?: ExportBatch) => Promise<ExportPage> {
  const reportKind = reportKindSchema.safeParse(kind);
  if (viewToken && (reportKind.success || kind === 'stock-journal'))
    return reportExportReplay(kind, input, viewToken);
  switch (kind) {
    case 'report-monthly':
    case 'report-details':
      return reportBatchReader(reportReader(kind, reportQuerySchema.parse(input), viewToken));
    case 'report-turnover':
      return reportBatchReader(derivedReportReader(kind, reportTurnoverQuerySchema.parse(input), viewToken));
    case 'report-aging':
      return reportBatchReader(derivedReportReader(kind, reportAgingQuerySchema.parse(input), viewToken));
    case 'report-stock-summary':
      return reportBatchReader(
        stockSummaryReader(reportStockSummaryQuerySchema.parse(input), viewToken),
      );
    case 'report-count-variance':
      return reportBatchReader(countVarianceReader(reportCountVarianceQuerySchema.parse(input)));
    case 'stock-journal':
      return reportBatchReader(journalReportReader(stockJournalReportQuerySchema.parse(input)));
    default:
      return listExportReader(kind, input);
  }
}
function listExportReader(
  kind: Exclude<ExportKind, `report-${string}` | 'stock-journal'>,
  input: Record<string, string>,
) {
  // P2-5：导出必须与列表当前筛选一致，`cf.<fieldKey>=值` 同样参与范围判定。
  const { query, filters } = takeCustomFieldFilters(input);
  switch (kind) {
    case 'inbound':
      return keysetReader(webInboundQuerySchema.parse(query), listWebInbound, filters);
    case 'outbound':
      return keysetReader(webOutboundQuerySchema.parse(query), listWebOutbound, filters);
    case 'stock':
      return keysetReader(webStockQuerySchema.parse(query), listWebStock);
    case 'audit':
      return keysetReader(webAuditQuerySchema.parse(query), listWebAudit);
  }
}

function keysetReader<Q extends { page: number; pageSize: number }>(
  query: Q,
  read: (db: Database, query: ListReadQuery<Q>) => Promise<ExportPage>,
  filters?: CustomFieldFilter[],
) {
  return async (db: Database, batch?: ExportBatch): Promise<ExportPage> => {
    let nextCursor: ExportCursor | undefined;
    const result = await read(db, {
      ...query,
      page: batch ? 1 : query.page,
      pageSize: batch?.size ?? query.pageSize,
      exportSnapshot: batch?.snapshot,
      ...(filters?.length ? { customFieldFilters: filters } : {}),
      exportKeyset: {
        after: batch?.after,
        accept: (cursor) => {
          nextCursor = cursor;
        },
      },
    });
    return { ...result, nextCursor };
  };
}

// Report rows are already frozen in memory by B7a-3. Adapt their array position
// without changing report SQL, snapshot replay or the public list contract.
function reportBatchReader(read: (db: Database, batch?: { page: number; size: number }) => Promise<ExportPage>) {
  return async (db: Database, batch?: ExportBatch): Promise<ExportPage> => {
    const position = batch?.after?.position ?? 0;
    const result = await read(db, batch ? { page: position / batch.size + 1, size: batch.size } : undefined);
    return {
      ...result,
      nextCursor: result.items.length ? { keys: [], position: position + result.items.length } : undefined,
    };
  };
}
