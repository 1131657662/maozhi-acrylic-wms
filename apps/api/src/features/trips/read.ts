import {
  tripDetailSchema,
  tripListSchema,
  tripSummaryListSchema,
  tripVehicleChangeListSchema,
  type Trip,
  type TripDetail,
} from '@wms/contracts';
import type { Database } from '../../db/mysql.ts';
import { isoDate } from '../../db/dates.ts';
import { getOrder } from '../outbound/repository.ts';
import { p52Ready, p61Ready } from '../../db/schema-support.ts';
import { activeTrip, loadTrip, requireP51, tripRowFromDb, tripSelect, type TripRow } from './policy.ts';
import { p24TableReady } from '../scan/p24.ts';
import { pendingReviewMap } from '../scan/review.ts';

interface TripPendingReviewRow {
  kind: 'job_item' | 'pending_item';
  id: string;
  barcode: string | null;
  lineId: string | null;
  lineNo: number | null;
  packages: number;
  weightGrams: number;
}

function tripFromRow(
  row: TripRow,
  totals: {
    packages: number;
    weightGrams: number;
    pendingItemCount: number;
    pendingReviewPackages: number;
    pendingReviewWeightGrams: number;
    pendingReviewItemCount: number;
  },
): Trip {
  return {
    id: row.id,
    orderId: row.orderId,
    tripNo: row.tripNo,
    status: row.status,
    vehicleNo: row.vehicleNo,
    containerNo: row.containerNo,
    vehicleId: row.vehicleId,
    businessDate: row.businessDate,
    effectiveBusinessDate: row.effectiveBusinessDate,
    openedBy: row.openedBy,
    openedAt: isoDate(row.openedAt),
    closedBy: row.closedBy,
    closedAt: row.closedAt == null ? null : isoDate(row.closedAt),
    cancelReason: row.cancelReason,
    shipmentId: row.shipmentId,
    packages: totals.packages,
    weightGrams: totals.weightGrams,
    pendingItemCount: totals.pendingItemCount,
    pendingReviewPackages: totals.pendingReviewPackages,
    pendingReviewWeightGrams: totals.pendingReviewWeightGrams,
    pendingReviewItemCount: totals.pendingReviewItemCount,
  };
}

interface TripTotals {
  shipmentPackages: number;
  shipmentWeightGrams: number;
  workPackages: number;
  workWeightGrams: number;
  draftPackages: number;
  draftWeightGrams: number;
  draftRows: number;
  pendingItemCount: number;
  /** P24：待核对工作项 + 待核对待归行（有效统计已排除，单列保留）。 */
  pendingReviewPackages: number;
  pendingReviewWeightGrams: number;
  pendingReviewItemCount: number;
}

async function tripTotals(db: Database, tripIds: string[]): Promise<Map<string, TripTotals>> {
  const result = new Map<string, TripTotals>();
  if (!tripIds.length) return result;
  const slots = tripIds.map(() => '?').join(',');
  const blank = (): TripTotals => ({
    shipmentPackages: 0,
    shipmentWeightGrams: 0,
    workPackages: 0,
    workWeightGrams: 0,
    draftPackages: 0,
    draftWeightGrams: 0,
    draftRows: 0,
    pendingItemCount: 0,
    pendingReviewPackages: 0,
    pendingReviewWeightGrams: 0,
    pendingReviewItemCount: 0,
  });
  for (const id of tripIds) result.set(id, blank());
  const reviewReady = await p24TableReady(db, 'catalog_entry_review_marks');
  const workReview = reviewReady
    ? "EXISTS(SELECT 1 FROM catalog_entry_review_marks m WHERE m.subject_kind='job_item' AND m.subject_id=wi.id AND m.status='pending')"
    : '0';
  const pendingReview = reviewReady
    ? "EXISTS(SELECT 1 FROM catalog_entry_review_marks m WHERE m.subject_kind='job_item' AND m.subject_id=outbound_pending_items.id AND m.status='pending')"
    : '0';
  for (const row of await db.all(
    `SELECT sh.trip_id AS tripId,COALESCE(SUM(sl.packages),0) AS packages,
      COALESCE(SUM(sl.weight_grams),0) AS weightGrams
     FROM outbound_shipments sh JOIN outbound_shipment_lines sl ON sl.shipment_id=sh.id
     WHERE sh.trip_id IN (${slots}) GROUP BY sh.trip_id`,
    tripIds,
  )) {
    const item = result.get(String(row.tripId))!;
    item.shipmentPackages = Number(row.packages);
    item.shipmentWeightGrams = Number(row.weightGrams);
  }
  for (const row of await db.all(
    `SELECT ws.trip_id AS tripId,
      COALESCE(SUM(CASE WHEN ${workReview} THEN 0 ELSE wi.piece_count END),0) AS packages,
      COALESCE(SUM(CASE WHEN ${workReview} THEN 0 ELSE wi.unit_weight_grams*wi.piece_count END),0) AS weightGrams,
      COALESCE(SUM(CASE WHEN ${workReview} THEN wi.piece_count ELSE 0 END),0) AS reviewPackages,
      COALESCE(SUM(CASE WHEN ${workReview} THEN wi.unit_weight_grams*wi.piece_count ELSE 0 END),0) AS reviewWeightGrams,
      COALESCE(SUM(CASE WHEN ${workReview} THEN 1 ELSE 0 END),0) AS reviewItems
     FROM outbound_work_items wi JOIN outbound_work_sessions ws ON ws.id=wi.session_id
     WHERE ws.trip_id IN (${slots}) AND wi.status='active' GROUP BY ws.trip_id`,
    tripIds,
  )) {
    const item = result.get(String(row.tripId))!;
    item.workPackages = Number(row.packages);
    item.workWeightGrams = Number(row.weightGrams);
    item.pendingReviewPackages += Number(row.reviewPackages);
    item.pendingReviewWeightGrams += Number(row.reviewWeightGrams);
    item.pendingReviewItemCount += Number(row.reviewItems);
  }
  for (const row of await db.all(
    `SELECT trip_id AS tripId,COALESCE(SUM(packages),0) AS packages,COALESCE(SUM(weight_grams),0) AS weightGrams,
      COUNT(*) AS rows_
     FROM outbound_trip_lines WHERE trip_id IN (${slots})
       AND disposition IN ('shipped','not_shipped','weight_pending') GROUP BY trip_id`,
    tripIds,
  )) {
    const item = result.get(String(row.tripId))!;
    item.draftPackages = Number(row.packages);
    item.draftWeightGrams = Number(row.weightGrams);
    item.draftRows = Number(row.rows_);
  }
  for (const row of await db.all(
    `SELECT trip_id AS tripId,
       COALESCE(SUM(CASE WHEN ${pendingReview} THEN 0 ELSE 1 END),0) AS n,
       COALESCE(SUM(CASE WHEN ${pendingReview} THEN 1 ELSE 0 END),0) AS reviewItems,
       COALESCE(SUM(CASE WHEN ${pendingReview} THEN pieces ELSE 0 END),0) AS reviewPackages,
       COALESCE(SUM(CASE WHEN ${pendingReview} THEN weight_grams ELSE 0 END),0) AS reviewWeightGrams
     FROM outbound_pending_items
     WHERE trip_id IN (${slots}) AND status IN ('pending','assigned') GROUP BY trip_id`,
    tripIds,
  )) {
    const item = result.get(String(row.tripId))!;
    item.pendingItemCount = Number(row.n);
    item.pendingReviewItemCount += Number(row.reviewItems);
    item.pendingReviewPackages += Number(row.reviewPackages);
    item.pendingReviewWeightGrams += Number(row.reviewWeightGrams);
  }
  return result;
}

function pickTotals(trip: TripRow, totals: TripTotals) {
  const review = {
    pendingReviewPackages: totals.pendingReviewPackages,
    pendingReviewWeightGrams: totals.pendingReviewWeightGrams,
    pendingReviewItemCount: totals.pendingReviewItemCount,
  };
  if (trip.status === 'confirmed')
    return {
      packages: totals.shipmentPackages,
      weightGrams: totals.shipmentWeightGrams,
      pendingItemCount: totals.pendingItemCount,
      ...review,
    };
  if (trip.status === 'cancelled')
    return { packages: 0, weightGrams: 0, pendingItemCount: totals.pendingItemCount, ...review };
  const useDraft = totals.draftRows > 0;
  return {
    packages: useDraft ? totals.draftPackages : totals.workPackages,
    weightGrams: useDraft ? totals.draftWeightGrams : totals.workWeightGrams,
    pendingItemCount: totals.pendingItemCount,
    ...review,
  };
}

export async function tripList(db: Database, orderId: string) {
  await requireP51(db);
  const order = await getOrder(db, orderId);
  const containerReady = await p61Ready(db);
  const tripDatesReady = await p52Ready(db);
  const rows = await db.all(
    `${tripSelect(containerReady, tripDatesReady)} WHERE t.order_id=? ORDER BY t.trip_no`,
    [orderId],
  );
  const ids = rows.map((row) => String(row.id));
  const totals = await tripTotals(db, ids);
  const items = rows.map((row) => {
    const trip: TripRow = tripRowFromDb(row);
    return tripFromRow(trip, pickTotals(trip, totals.get(trip.id)!));
  });
  const current = items.find((trip) => ['loading', 'weight_pending'].includes(trip.status)) ?? null;
  return tripListSchema.parse({
    items,
    current,
    nextTripNo: items.reduce((max, trip) => Math.max(max, trip.tripNo), 0) + 1,
    revision: order.revision,
    digest: order.digest,
    containerReady,
  });
}

export async function tripDetail(db: Database, orderId: string, tripId: string): Promise<TripDetail> {
  await requireP51(db);
  const row = await loadTrip(db, orderId, tripId);
  const totals = await tripTotals(db, [row.id]);
  const base = tripFromRow(row, pickTotals(row, totals.get(row.id)!));
  const lines = await db.all(
    `SELECT tl.line_id AS lineId,l.line_position AS linePosition,tl.disposition,tl.packages,
      tl.weight_grams AS weightGrams,tl.not_shipped_reason AS notShippedReason,tl.version,
      tl.updated_by AS updatedBy,tl.updated_at AS updatedAt
     FROM outbound_trip_lines tl JOIN outbound_lines l ON l.id=tl.line_id
     WHERE tl.trip_id=? ORDER BY l.line_position,l.id`,
    [tripId],
  );
  const reviewReady = await p24TableReady(db, 'catalog_entry_review_marks');
  const reviewItems: TripPendingReviewRow[] = [];
  if (reviewReady) {
    const workItems = await db.all(
      `SELECT wi.id,wi.barcode,wi.line_id AS lineId,wi.line_no AS lineNo,
         wi.piece_count AS packages,wi.unit_weight_grams*wi.piece_count AS weightGrams
       FROM outbound_work_items wi JOIN outbound_work_sessions ws ON ws.id=wi.session_id
       WHERE ws.trip_id=? AND wi.status='active'
         AND EXISTS(SELECT 1 FROM catalog_entry_review_marks m
           WHERE m.subject_kind='job_item' AND m.subject_id=wi.id AND m.status='pending')`,
      [tripId],
    );
    for (const item of workItems)
      reviewItems.push({
        kind: 'job_item',
        id: String(item.id),
        barcode: item.barcode == null ? null : String(item.barcode),
        lineId: item.lineId == null ? null : String(item.lineId),
        lineNo: item.lineNo == null ? null : Math.max(Number(item.lineNo), 1),
        packages: Number(item.packages),
        weightGrams: Number(item.weightGrams),
      });
    const pendingItems = await db.all(
      `SELECT pi.id,pi.barcode,pi.assigned_line_id AS lineId,l.line_position AS linePosition,
         pi.pieces AS packages,pi.weight_grams AS weightGrams
       FROM outbound_pending_items pi LEFT JOIN outbound_lines l ON l.id=pi.assigned_line_id
       WHERE pi.trip_id=? AND pi.status IN ('pending','assigned')
         AND EXISTS(SELECT 1 FROM catalog_entry_review_marks m
           WHERE m.subject_kind='job_item' AND m.subject_id=pi.id AND m.status='pending')`,
      [tripId],
    );
    for (const item of pendingItems)
      reviewItems.push({
        kind: 'pending_item',
        id: String(item.id),
        barcode: item.barcode == null ? null : String(item.barcode),
        lineId: item.lineId == null ? null : String(item.lineId),
        lineNo: item.linePosition == null ? null : Math.max(Number(item.linePosition), 1),
        packages: Number(item.packages),
        weightGrams: Number(item.weightGrams),
      });
  }
  const reviews = await pendingReviewMap(
    db,
    'job_item',
    reviewItems.map((item) => item.id),
  );
  return tripDetailSchema.parse({
    ...base,
    lines: lines.map((line) => ({
      lineId: String(line.lineId),
      lineNo: Math.max(Number(line.linePosition), 1),
      disposition: String(line.disposition),
      actualPackages: line.packages == null ? null : Number(line.packages),
      actualWeightGrams: line.weightGrams == null ? null : Number(line.weightGrams),
      notShippedReason: line.notShippedReason == null ? null : String(line.notShippedReason),
      version: Number(line.version),
      updatedBy: String(line.updatedBy),
      updatedAt: isoDate(line.updatedAt),
    })),
    pendingReviewItems: reviewItems
      .map((item) => {
        const review = reviews.get(item.id);
        return {
          ...item,
          reasons: review?.reasons ?? [],
          note: review?.note ?? null,
        };
      })
      .sort((left, right) => left.kind.localeCompare(right.kind) || left.id.localeCompare(right.id)),
  });
}

export async function currentTrip(db: Database, orderId: string) {
  await requireP51(db);
  const row = await activeTrip(db, orderId);
  if (!row) return null;
  return tripDetail(db, orderId, row.id);
}

export async function tripVehicleChanges(db: Database, orderId: string) {
  await requireP51(db);
  const rows = await db.all(
    `SELECT vc.id,vc.order_id AS orderId,vc.trip_id AS oldTripId,t.trip_no AS oldTripNo,
      vc.old_vehicle_no AS oldVehicleNo,vc.new_vehicle_no AS newVehicleNo,vc.reason,
      vc.changed_by AS changedBy,vc.changed_at AS changedAt
     FROM outbound_trip_vehicle_changes vc
     JOIN outbound_trips t ON t.id=vc.trip_id
     WHERE vc.order_id=? ORDER BY vc.changed_at,vc.id`,
    [orderId],
  );
  return tripVehicleChangeListSchema.parse({
    items: rows.map((row) => ({
      id: String(row.id),
      orderId: String(row.orderId),
      oldTripId: String(row.oldTripId),
      oldTripNo: Number(row.oldTripNo),
      oldVehicleNo: String(row.oldVehicleNo),
      newVehicleNo: String(row.newVehicleNo),
      reason: row.reason == null ? null : String(row.reason),
      changedBy: String(row.changedBy),
      changedAt: isoDate(row.changedAt),
    })),
  });
}

/** 列表 chip 用只读批量摘要；未知/已删除 id 返回 found:false，不抛 404。 */
export async function tripSummaries(db: Database, orderIds: string[]) {
  await requireP51(db);
  const ids = [...new Set(orderIds)];
  if (!ids.length) return tripSummaryListSchema.parse({ items: [] });
  const slots = ids.map(() => '?').join(',');
  const orders = await db.all(
    `SELECT id FROM outbound_orders WHERE source_del_flag=0 AND id IN (${slots})`,
    ids,
  );
  const found = new Set(orders.map((row) => String(row.id)));
  const trips = found.size
    ? await db.all(
        `SELECT id,order_id AS orderId,trip_no AS tripNo,status
         FROM outbound_trips WHERE order_id IN (${[...found].map(() => '?').join(',')})
         ORDER BY order_id,trip_no`,
        [...found],
      )
    : [];
  const byOrder = new Map<
    string,
    Array<{ id: string; tripNo: number; status: 'loading' | 'weight_pending' | 'confirmed' | 'cancelled' }>
  >();
  for (const row of trips) {
    const orderId = String(row.orderId);
    const list = byOrder.get(orderId) ?? [];
    list.push({
      id: String(row.id),
      tripNo: Number(row.tripNo),
      status: String(row.status) as 'loading' | 'weight_pending' | 'confirmed' | 'cancelled',
    });
    byOrder.set(orderId, list);
  }
  return tripSummaryListSchema.parse({
    items: ids.map((orderId) => {
      const list = byOrder.get(orderId) ?? [];
      const currentTrip = list.find((trip) => ['loading', 'weight_pending'].includes(trip.status)) ?? null;
      const lastTrip = list.at(-1) ?? null;
      const effective = currentTrip ?? lastTrip;
      return {
        orderId,
        found: found.has(orderId),
        tripStatus: effective?.status ?? null,
        tripNo: effective?.tripNo ?? null,
        currentTrip,
        lastTrip,
        nextTripNo: (lastTrip?.tripNo ?? 0) + 1,
        tripCount: list.length,
      };
    }),
  });
}
