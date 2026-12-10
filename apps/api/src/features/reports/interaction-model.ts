import { reportDetailRowSchema, type ActiveReportKind, type ReportQuery } from '@wms/contracts';
import type { Database } from '../../db/mysql.ts';
import { buildProjection } from './projection.ts';
import { readDatedEvents, type DatedEvent } from './restated-events.ts';
import { buildRestatement, postedView } from './restated.ts';
import { baseFacets, matchesEvent, visibleEvents } from './facets.ts';
import type { ReportSnapshot } from './snapshot.ts';
import { displayTotals } from './display-totals.ts';

function detailRows(events: DatedEvent[], projection: Awaited<ReturnType<typeof buildProjection>>, query: ReportQuery) {
  const sign = query.direction === 'asc' ? 1 : -1;
  const key = ['postedAt', 'period'].includes(query.sortBy)
    ? query.basis === 'restated'
      ? 'reportingDate'
      : 'localTime'
    : query.sortBy;
  return [...events]
    .sort(
      (a, b) =>
        sign *
        (String(a[key as keyof DatedEvent] ?? '9999').localeCompare(String(b[key as keyof DatedEvent] ?? '9999')) ||
          a.sequence - b.sequence),
    )
    .map((event) => {
      const cell = projection.cells.get(JSON.stringify([event.warehouseCode, event.productCode]));
      const row: Record<string, unknown> = {
        ...event,
        checkState: cell?.periods.get(event.localTime?.slice(0, 7) ?? '')?.checkState ?? '不可验证',
      };
      if (query.basis === 'posted') {
        delete row.effectiveBusinessDate;
        delete row.reportingDate;
        delete row.dateReason;
      }
      return reportDetailRowSchema.parse(
        Object.fromEntries(Object.keys(reportDetailRowSchema.shape).map((k) => [k, row[k as keyof typeof row]])),
      );
    });
}
/** 出入库明细读模型（P9 后 `/web/reports/:kind` 仅 details 使用）。 */
export async function interactionModel(
  db: Database,
  options: { kind: ActiveReportKind; query: ReportQuery; snapshot: ReportSnapshot },
) {
  const { kind, query, snapshot } = options,
    broadQuery = { ...query, warehouseCodes: undefined };
  const broad = await buildProjection(db, broadQuery, { snapshot });
  const projection = query.warehouseCodes ? await buildProjection(db, query, { snapshot }) : broad;
  const restated = query.basis === 'restated' ? await buildRestatement(db, query, projection) : undefined;
  const rawEvents = await readDatedEvents(db, broadQuery, broad);
  const events =
    query.basis === 'posted'
      ? rawEvents.map((e) => ({ ...e, reportingDate: e.localTime?.slice(0, 10) ?? null }))
      : rawEvents;
  const selected = visibleEvents(events, query).filter((e) => matchesEvent(e, query));
  const rows = detailRows(selected, projection, query);
  return {
    totals: displayTotals(kind, rows),
    rows,
    report: projection.metadata,
    view: restated?.view ?? postedView(projection),
    facets: baseFacets(events, [], query, true),
  };
}
