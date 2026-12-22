import { z } from 'zod';
import type { ReportQuery } from '@wms/contracts';
import type { Database } from '../../db/mysql.ts';
import type { LedgerEvent, Projection } from './types.ts';
import { dimensionFilter, ledgerFields, ledgerFrom } from './sql.ts';
import { normalizeEvent } from './normalize.ts';
import {
  REPORT_BATCH_SIZE,
  snapshotLocalTime,
  type DateCorrectionEvidence,
  type ReportSnapshot,
} from './snapshot.ts';
import { reportCopy } from './copy.ts';

export interface DatedEvent extends LedgerEvent {
  effectiveBusinessDate: string | null;
  reportingDate: string | null;
  dateReason: string;
}
function businessDay(value: string | null): string | null {
  const result = z.iso.date().safeParse(value);
  return result.success ? result.data : null;
}
function effectiveDates(snapshot: ReportSnapshot): Map<string, string> {
  const latest = new Map<string, string>();
  for (const row of snapshot.corrections) latest.set(JSON.stringify([row.documentKind, row.documentId]), row.afterDate);
  return latest;
}
interface TripDates {
  businessDate: string | null;
  effectiveBusinessDate: string | null;
}
function dbMillis(value: string | null | undefined): number {
  if (!value) return Number.NaN;
  const normalized = value.includes('T') ? value : `${value.replace(' ', 'T')}Z`;
  return Date.parse(normalized);
}
/**
 * R1 SR01：按快照时点冻结的趟证据计算每趟统一有效业务日（与 F02 outboundTripBusinessDateSql 同口径）：
 * 最新趟级更正 > 仅 closed_at <= dc.created_at 的历史整单兼容 > 趟原始业务日；以 operationId 映射到确认流水事件。
 */
function tripDates(snapshot: ReportSnapshot): Map<string, TripDates> {
  const documents = new Map<string, DateCorrectionEvidence[]>();
  for (const row of snapshot.corrections) {
    if (row.documentKind !== 'outbound') continue;
    const list = documents.get(row.documentId) ?? [];
    list.push(row);
    documents.set(row.documentId, list);
  }
  const result = new Map<string, TripDates>();
  for (const trip of snapshot.tripDates) {
    let effective = businessDay(trip.afterDate);
    if (!effective) {
      const closedAt = dbMillis(trip.closedAt);
      const applicable = (documents.get(trip.orderId) ?? [])
        .filter((row) => Number.isFinite(closedAt) && closedAt <= dbMillis(row.createdAt))
        .sort((left, right) => right.revision - left.revision)[0];
      effective = businessDay(applicable?.afterDate ?? null);
    }
    effective = effective ?? businessDay(trip.businessDate);
    result.set(trip.operationId, { businessDate: businessDay(trip.businessDate), effectiveBusinessDate: effective });
  }
  return result;
}
function datedEvent(event: LedgerEvent, dates: Map<string, string>, trips: Map<string, TripDates>): DatedEvent {
  if (event.family !== 'inbound' && event.family !== 'outbound')
    return {
      ...event,
      effectiveBusinessDate: null,
      reportingDate: event.localTime?.slice(0, 10) ?? null,
      dateReason: reportCopy.postedException,
    };
  const trip = event.operationType === 'outbound.confirm' && event.operationId ? trips.get(event.operationId) : undefined;
  if (trip) {
    const original = trip.businessDate ?? businessDay(event.businessDate);
    const effectiveBusinessDate = trip.effectiveBusinessDate ?? original;
    return {
      ...event,
      businessDate: original,
      effectiveBusinessDate,
      reportingDate: effectiveBusinessDate,
      dateReason: effectiveBusinessDate ? '' : reportCopy.missingBusinessDate,
    };
  }
  // 出库数量更正/撤销没有单一趟可映射：其流水 effective_date 已按确认时的有效日/原确认日写入，
  // 重述以流水归属日为准（不再回退到订单日或整单更正日）。
  const journalDay =
    event.family === 'outbound' &&
    !event.historical &&
    (event.operationType === 'stock.correct' || event.operationType === 'outbound.reverse')
      ? businessDay(event.journalEffectiveDate)
      : null;
  if (journalDay)
    return {
      ...event,
      effectiveBusinessDate: journalDay,
      reportingDate: journalDay,
      dateReason: '',
    };
  const original = businessDay(event.businessDate);
  const corrected = event.documentId ? dates.get(JSON.stringify([event.family, event.documentId])) : undefined;
  const effectiveBusinessDate = original ? (corrected ?? original) : null;
  return {
    ...event,
    effectiveBusinessDate,
    reportingDate: effectiveBusinessDate,
    dateReason: effectiveBusinessDate ? '' : reportCopy.missingBusinessDate,
  };
}
export async function readDatedEvents(db: Database, query: ReportQuery, projection: Projection): Promise<DatedEvent[]> {
  const filter = dimensionFilter(query),
    snapshot = projection.snapshot;
  const dates = effectiveDates(snapshot),
    trips = tripDates(snapshot),
    events: DatedEvent[] = [],
    cutoff = snapshotLocalTime(snapshot);
  let cursor = 0;
  for (;;) {
    const rows = await db.all(
      `SELECT ${ledgerFields(projection.layered)} ${ledgerFrom(projection.layered)}
      WHERE s.id>? AND s.id<=? ${filter.sql} ORDER BY s.id LIMIT ?`,
      [cursor, snapshot.watermarks.journalMaxId, ...filter.values, REPORT_BATCH_SIZE],
    );
    if (!rows.length) return events;
    for (const row of rows) {
      const event = normalizeEvent(row);
      cursor = event.sequence;
      if (!event.deleted && (!event.localTime || event.localTime <= cutoff))
        events.push(datedEvent(event, dates, trips));
    }
  }
}
export function restatedEventsFromProjection(projection: Projection): DatedEvent[] {
  const dates = effectiveDates(projection.snapshot);
  const trips = tripDates(projection.snapshot);
  return [...projection.cells.values()]
    .flatMap((cell) => cell.events ?? [])
    .sort((left, right) => left.sequence - right.sequence)
    .map((event) => datedEvent(event, dates, trips));
}
export function dayInRange(day: string | null, query: Pick<ReportQuery, 'fromDay' | 'toDay'>): boolean {
  return day !== null && day >= query.fromDay && day <= query.toDay;
}
