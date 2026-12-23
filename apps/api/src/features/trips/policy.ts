import { normalizeContainerNo, type Detail } from '@wms/contracts';
import { createHash, randomUUID } from 'node:crypto';
import type { Database } from '../../db/mysql.ts';
import { sqlDate } from '../../db/dates.ts';
import { p51Ready, p52Ready, p61Ready } from '../../db/schema-support.ts';
import { AppError, ensure } from '../../shared/errors.ts';
import type { Actor } from '../../shared/audit.ts';
import { outboundTripBusinessDateSql } from '../inventory/effective-date.ts';

export interface TripRow {
  id: string;
  orderId: string;
  tripNo: number;
  status: 'loading' | 'weight_pending' | 'confirmed' | 'cancelled';
  vehicleNo: string;
  containerNo: string | null;
  vehicleId: string | null;
  businessDate: string | null;
  /** R1 F10：统一趟有效业务日（最新趟级更正 > 仅当时已确认趟的历史整单兼容 > 趟原始业务日；未 054 旧库=原值）。 */
  effectiveBusinessDate: string | null;
  openedBy: string;
  openedAt: string;
  closedBy: string | null;
  closedAt: string | null;
  cancelReason: string | null;
  shipmentId: string | null;
}

/** P21：未 061 的旧库不选 container_no 列，读路径统一降级为 NULL。 */
export function tripSelect(containerReady: boolean, tripDatesReady = false): string {
  return `SELECT t.id,t.order_id AS orderId,t.trip_no AS tripNo,t.status,t.vehicle_no AS vehicleNo,
  ${containerReady ? 't.container_no' : 'NULL'} AS containerNo,
  t.vehicle_id AS vehicleId,t.business_date AS businessDate,
  ${tripDatesReady ? outboundTripBusinessDateSql('t') : 't.business_date'} AS effectiveBusinessDate,
  t.opened_by AS openedBy,t.opened_at AS openedAt,
  t.closed_by AS closedBy,t.closed_at AS closedAt,t.cancel_reason AS cancelReason,s.id AS shipmentId
  FROM outbound_trips t LEFT JOIN outbound_shipments s ON s.trip_id=t.id`;
}
export function tripRowFromDb(row: Record<string, unknown>): TripRow {
  return {
    id: String(row.id),
    orderId: String(row.orderId),
    tripNo: Number(row.tripNo),
    status: String(row.status) as TripRow['status'],
    vehicleNo: String(row.vehicleNo),
    containerNo: row.containerNo == null ? null : String(row.containerNo),
    vehicleId: row.vehicleId == null ? null : String(row.vehicleId),
    businessDate: row.businessDate == null ? null : String(row.businessDate),
    effectiveBusinessDate: row.effectiveBusinessDate == null ? null : String(row.effectiveBusinessDate),
    openedBy: String(row.openedBy),
    openedAt: String(row.openedAt),
    closedBy: row.closedBy == null ? null : String(row.closedBy),
    closedAt: row.closedAt == null ? null : String(row.closedAt),
    cancelReason: row.cancelReason == null ? null : String(row.cancelReason),
    shipmentId: row.shipmentId == null ? null : String(row.shipmentId),
  };
}

export async function requireP51(db: Database): Promise<void> {
  if (!(await p51Ready(db)))
    throw new AppError('SCHEMA_NOT_MIGRATED', '当前系统版本暂不支持趟次与修改计划，请联系系统维护人员。', 409);
}

/** P21：非空趟次柜号在未 061 的旧库 fail closed 409（事务内任何写入前检查）。 */
export function assertTripContainerWritable(containerNo: string | null, ready: boolean): void {
  if (containerNo != null && !ready)
    throw new AppError('SCHEMA_NOT_MIGRATED', '当前系统版本暂不支持趟次柜号，请联系系统维护人员。', 409);
}

/**
 * P21 首趟默认：仅 p61Ready=true 且 trip_no=1 且请求未传（undefined）时取当时计划柜号（trim，空→null）；
 * 显式 null/空 → 不带入；旧库未传/空/null → NULL（不套计划默认）；显式非空且旧库 → 409。
 */
export async function resolveTripContainer(
  db: Database,
  orderId: string,
  tripNo: number,
  explicit: string | null | undefined,
  ready: boolean,
): Promise<string | null> {
  let value: string | null;
  if (explicit !== undefined) value = normalizeContainerNo(explicit);
  else if (ready && tripNo === 1) {
    const order = await db.get('SELECT container_no AS containerNo FROM outbound_orders WHERE id=?', [orderId]);
    value = normalizeContainerNo(order?.containerNo == null ? null : String(order.containerNo));
  } else value = null;
  assertTripContainerWritable(value, ready);
  return value;
}

/** P21 保存/确认：undefined 表示保持；null/空清空；非空 trim 保存（旧库非空 409）。 */
export function resolveWritableContainer(
  explicit: string | null | undefined,
  ready: boolean,
): string | null | undefined {
  if (explicit === undefined) return undefined;
  const value = normalizeContainerNo(explicit);
  assertTripContainerWritable(value, ready);
  return value;
}

export async function loadTrip(
  db: Database,
  orderId: string,
  tripId: string,
  lock = false,
): Promise<TripRow> {
  const containerReady = await p61Ready(db);
  const tripDatesReady = await p52Ready(db);
  const row = await db.get(
    `${tripSelect(containerReady, tripDatesReady)} WHERE t.id=? AND t.order_id=?${lock ? ' FOR UPDATE' : ''}`,
    [tripId, orderId],
  );
  if (!row) throw new AppError('TRIP_NOT_FOUND', '趟次不存在或不属于本出库单', 404);
  return tripRowFromDb(row);
}

export async function activeTrip(db: Database, orderId: string, lock = false): Promise<TripRow | null> {
  const containerReady = await p61Ready(db);
  const tripDatesReady = await p52Ready(db);
  const row = await db.get(
    `${tripSelect(containerReady, tripDatesReady)} WHERE t.order_id=? AND t.status IN ('loading','weight_pending')${lock ? ' FOR UPDATE' : ''}`,
    [orderId],
  );
  if (!row) return null;
  return loadTrip(db, orderId, String(row.id), false);
}

export async function nextTripNo(db: Database, orderId: string): Promise<number> {
  const row = await db.get('SELECT COALESCE(MAX(trip_no),0)+1 AS n FROM outbound_trips WHERE order_id=?', [orderId]);
  return Number(row?.n ?? 1);
}

export async function assertTripOrder(db: Database, orderId: string, order: Detail): Promise<void> {
  const header = await db.get('SELECT source_id FROM outbound_orders WHERE id=?', [orderId]);
  ensure(header?.source_id === null, 'LEGACY_ORDER', '历史出库单只读，不能开趟或登记装车');
  ensure(
    ['open', 'partially_shipped'].includes(order.status),
    'PLAN_CLOSED',
    '单据已结单，不能开趟或登记装车',
  );
}

export function assertTripEditable(trip: TripRow): void {
  ensure(
    ['loading', 'weight_pending'].includes(trip.status),
    'TRIP_NOT_OPEN',
    '本趟已确认或已取消，不能再编辑',
  );
}

/** 空车换车/取消趟次前的证据检查：有活动装车项、待归行或已保存草稿即拒绝。 */
export async function assertTripEmpty(db: Database, trip: TripRow): Promise<void> {
  const work = await db.get(
    `SELECT wi.id FROM outbound_work_items wi JOIN outbound_work_sessions ws ON ws.id=wi.session_id
     WHERE ws.trip_id=? AND wi.status='active' LIMIT 1`,
    [trip.id],
  );
  const pending = await db.get(
    "SELECT id FROM outbound_pending_items WHERE trip_id=? AND status IN ('pending','assigned') LIMIT 1",
    [trip.id],
  );
  const draft = await db.get(
    `SELECT id FROM outbound_trip_lines WHERE trip_id=?
     AND (disposition<>'unrecorded' OR packages IS NOT NULL OR weight_grams IS NOT NULL) LIMIT 1`,
    [trip.id],
  );
  if (work || pending || draft)
    throw new AppError('TRIP_HAS_ACTIVE_ITEMS', '本趟已有装车记录、临时登记或草稿，不能换车或取消。请先核对本趟明细。', 409);
}

/**
 * 确认时解析趟次：显式 tripId 优先；否则取活动趟；没有活动趟则按旧调用自动开一趟。
 * 旧库（未 053）返回 null，确认链路保持原行为。
 */
export async function resolveConfirmTrip(
  db: Database,
  order: Detail,
  tripId: string | undefined,
  inputVehicleNo: string | undefined,
  actor: Actor,
): Promise<TripRow | null> {
  if (!(await p51Ready(db))) return null;
  let trip = tripId
    ? await loadTrip(db, order.id, tripId, true)
    : await activeTrip(db, order.id, true);
  if (!trip) trip = await ensureActiveTrip(db, order, actor, inputVehicleNo);
  ensure(
    ['loading', 'weight_pending'].includes(trip.status),
    'TRIP_CLOSED',
    '本趟已确认或已取消，不能再次确认',
  );
  if (inputVehicleNo && inputVehicleNo !== trip.vehicleNo)
    throw new AppError('TRIP_VEHICLE_MISMATCH', '确认车号与本趟车号不一致，请先换车或刷新', 409, {
      tripVehicleNo: trip.vehicleNo,
      inputVehicleNo,
    });
  return trip;
}

/** 取当前活动趟；没有则按单头当前车号自动开一趟（首次登记/扫码）。 */
export async function ensureActiveTrip(
  db: Database,
  order: Detail,
  actor: Actor,
  vehicleNo?: string,
): Promise<TripRow> {
  return ensureActiveTripForOrder(db, order.id, actor, vehicleNo ?? order.vehicleNo, order.vehicleId ?? null);
}

export async function ensureActiveTripForOrder(
  db: Database,
  orderId: string,
  actor: Actor,
  vehicleNo?: string,
  vehicleId: string | null = null,
): Promise<TripRow> {
  const active = await activeTrip(db, orderId, true);
  if (active) return active;
  let currentVehicleNo = vehicleNo ?? '';
  let currentVehicleId = vehicleId;
  if (!currentVehicleNo) {
    const order = await db.get('SELECT vehicle_no AS vehicleNo,vehicle_id AS vehicleId FROM outbound_orders WHERE id=?', [
      orderId,
    ]);
    currentVehicleNo = String(order?.vehicleNo ?? '');
    currentVehicleId = order?.vehicleId == null ? null : String(order.vehicleId);
  }
  const id = randomUUID();
  const tripNo = await nextTripNo(db, orderId);
  const containerReady = await p61Ready(db);
  const containerNo = await resolveTripContainer(db, orderId, tripNo, undefined, containerReady);
  const base = [id, orderId, tripNo, currentVehicleNo, currentVehicleId, actor.username, sqlDate(new Date().toISOString())];
  if (containerReady)
    await db.run(
      `INSERT INTO outbound_trips(id,order_id,trip_no,status,vehicle_no,vehicle_id,opened_by,opened_at,container_no)
       VALUES(?,?,?,'loading',?,?,?,?,?)`,
      [...base, containerNo],
    );
  else
    await db.run(
      `INSERT INTO outbound_trips(id,order_id,trip_no,status,vehicle_no,vehicle_id,opened_by,opened_at)
       VALUES(?,?,?,'loading',?,?,?,?)`,
      base,
    );
  return loadTrip(db, orderId, id, true);
}

/**
 * P5-1 O8：同一货主同一实物包在任意单/趟只能有一个有效归属。
 * 检查其他单的活动作业项、待归行与未撤销扫码事实；不同货主互不影响。
 */
export async function assertBarcodeOwnedElsewhere(
  db: Database,
  orderId: string,
  ownerCode: string,
  barcode: string,
): Promise<void> {
  const lockName = `wms:package:${createHash('sha1').update(`${ownerCode}\0${barcode}`).digest('hex')}`;
  if (!(await db.acquireNamedLock(lockName)))
    throw new AppError('PACKAGE_CLAIM_BUSY', '该包正在其他单据登记，请稍后重试', 409, { barcode });
  const ready = await p51Ready(db);
  const work = await db.get(
    `SELECT o.order_no AS orderNo,${ready ? 't.trip_no' : 'NULL'} AS tripNo,wi.line_no AS lineNo
     FROM outbound_work_items wi JOIN outbound_orders o ON o.id=wi.order_id
     LEFT JOIN outbound_work_sessions ws ON ws.id=wi.session_id
     ${ready ? 'LEFT JOIN outbound_trips t ON t.id=ws.trip_id' : ''}
     WHERE wi.owner_code=? AND wi.barcode=? AND wi.status='active' AND wi.order_id<>?
       AND o.status NOT IN ('cancelled','voided') LIMIT 1 FOR UPDATE`,
    [ownerCode, barcode, orderId],
  );
  if (work)
    throw new AppError(
      'PACKAGE_ALREADY_COUNTED',
      `该包已记在出库单 ${String(work.orderNo)}${work.tripNo == null ? '' : ` 第 ${Number(work.tripNo)} 趟`}，不能重复登记`,
      409,
      {
        barcode,
        originalOrderNo: String(work.orderNo),
        originalTripNo: work.tripNo == null ? null : Number(work.tripNo),
        originalLineNo: Number(work.lineNo),
      },
    );
  if (!ready) return;
  const pending = await db.get(
    `SELECT o.order_no AS orderNo,t.trip_no AS tripNo
     FROM outbound_pending_items pi JOIN outbound_orders o ON o.id=pi.order_id
       LEFT JOIN outbound_trips t ON t.id=pi.trip_id
       WHERE pi.owner_code=? AND pi.barcode=? AND pi.status IN ('pending','assigned') AND pi.order_id<>?
       AND o.status NOT IN ('cancelled','voided') LIMIT 1 FOR UPDATE`,
    [ownerCode, barcode, orderId],
  );
  if (pending)
    throw new AppError(
      'PACKAGE_ALREADY_COUNTED',
      `该包已记在出库单 ${String(pending.orderNo)}${pending.tripNo == null ? '' : ` 第 ${Number(pending.tripNo)} 趟`} 的待归行，不能重复登记`,
      409,
      {
        barcode,
        originalOrderNo: String(pending.orderNo),
        originalTripNo: pending.tripNo == null ? null : Number(pending.tripNo),
      },
    );
  const fact = await db.get(
    `SELECT o.order_no AS orderNo,t.trip_no AS tripNo
     FROM scan_facts f JOIN outbound_orders o ON o.id=f.plan_id
       LEFT JOIN outbound_trips t ON t.id=f.trip_id
       WHERE o.owner_code=? AND f.barcode=? AND f.revoked_at IS NULL AND f.plan_id<>?
       AND o.status NOT IN ('cancelled','voided') LIMIT 1 FOR UPDATE`,
    [ownerCode, barcode, orderId],
  );
  if (fact)
    throw new AppError(
      'PACKAGE_ALREADY_COUNTED',
      `该包已记在出库单 ${String(fact.orderNo)}${fact.tripNo == null ? '' : ` 第 ${Number(fact.tripNo)} 趟`}，不能重复登记`,
      409,
      {
        barcode,
        originalOrderNo: String(fact.orderNo),
        originalTripNo: fact.tripNo == null ? null : Number(fact.tripNo),
      },
    );
}

export async function finishTrip(
  db: Database,
  trip: TripRow,
  vehicleNo: string,
  businessDate: string,
  actor: Actor,
  containerNo?: string | null,
  containerReady = false,
  containerType?: 'large' | 'small' | null,
  containerTypeReady = false,
): Promise<void> {
  const now = sqlDate(new Date().toISOString());
  const writeContainer = containerReady && containerNo !== undefined;
  await db.run(
    `UPDATE outbound_trips SET status='confirmed',vehicle_no=?,business_date=?,closed_by=?,closed_at=?${
      writeContainer ? (containerTypeReady ? ',container_no=?,container_type=?' : ',container_no=?') : ''
    }
     WHERE id=? AND status IN ('loading','weight_pending')`,
    [
      vehicleNo,
      businessDate,
      actor.username,
      now,
      ...(writeContainer ? (containerTypeReady ? [containerNo ?? null, containerType ?? null] : [containerNo ?? null]) : []),
      trip.id,
    ],
  );
  await db.run(
    `UPDATE outbound_work_sessions SET status='closed',closed_by=?,closed_at=?,updated_at=?
     WHERE trip_id=? AND status='open'`,
    [actor.username, now, now, trip.id],
  );
}
