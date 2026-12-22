import { randomUUID } from 'node:crypto';
import {
  tripCancelInputSchema,
  tripDetailSchema,
  tripListSchema,
  tripSaveInputSchema,
  tripStartInputSchema,
  tripVehicleInputSchema,
  normalizeContainerNo,
  type Detail,
  type TripLineInput,
} from '@wms/contracts';
import type { Database } from '../../db/mysql.ts';
import { sqlDate } from '../../db/dates.ts';
import { checkRevision, lockPlan } from '../../shared/command.ts';
import { replayCommand, saveCommand } from '../../shared/idempotency.ts';
import { audit, type Actor } from '../../shared/audit.ts';
import { AppError } from '../../shared/errors.ts';
import { getOrder } from '../outbound/repository.ts';
import { resolveDocumentVehicle, recordVehicleUse } from '../master-data/vehicles.ts';
import { p61Ready } from '../../db/schema-support.ts';
import { tripDetail, tripList } from './read.ts';
import {
  activeTrip,
  assertTripContainerWritable,
  assertTripEditable,
  assertTripEmpty,
  assertTripOrder,
  loadTrip,
  nextTripNo,
  requireP51,
  resolveTripContainer,
  resolveWritableContainer,
} from './policy.ts';

function tripInputError(fields: Array<{ path: (string | number)[]; message: string }>): never {
  throw new AppError('ACTUAL_QUANTITY_INVALID', '本趟实发数量不完整或状态不符，请核对', 422, {
    fields,
  });
}

function normalizeTripLines(order: Detail, lines: TripLineInput[]): void {
  const seen = new Set<string>();
  const issues: Array<{ path: (string | number)[]; message: string }> = [];
  for (const [index, line] of lines.entries()) {
    if (seen.has(line.lineId)) {
      issues.push({ path: ['lines', index, 'lineId'], message: '同一行不能重复提交' });
      continue;
    }
    seen.add(line.lineId);
    if (!order.lines.some((candidate) => candidate.id === line.lineId)) {
      issues.push({ path: ['lines', index, 'lineId'], message: '该行不属于当前出库单' });
      continue;
    }
    const packages = line.actualPackages ?? null;
    const weight = line.actualWeightGrams ?? null;
    if (line.disposition === 'shipped' && (packages == null || weight == null))
      issues.push({ path: ['lines', index, 'disposition'], message: '已装行必须同时填写实发包数和实发重量' });
    if (line.disposition === 'weight_pending' && packages != null && weight != null)
      issues.push({ path: ['lines', index, 'disposition'], message: '待补重量行必须至少缺少包数或重量' });
    if (line.disposition === 'not_shipped' && ((packages ?? 0) !== 0 || (weight ?? 0) !== 0))
      issues.push({ path: ['lines', index, 'disposition'], message: '本趟未装行不能填写实发数量' });
    if (line.disposition === 'unrecorded' && (packages != null || weight != null))
      issues.push({ path: ['lines', index, 'disposition'], message: '尚无记录行不能填写实发数量' });
  }
  if (issues.length) tripInputError(issues);
}

async function useVehicle(
  tx: Database,
  order: Detail,
  vehicleNo: string,
  actor: Actor,
): Promise<string> {
  const vehicle = await resolveDocumentVehicle(tx, vehicleNo, actor);
  await recordVehicleUse(tx, vehicle.id, order.id);
  await tx.run('UPDATE outbound_orders SET vehicle_no=?,vehicle_id=?,revision=revision+1 WHERE id=?', [
    vehicleNo,
    vehicle.id,
    order.id,
  ]);
  return vehicle.id;
}

export async function startTrip(db: Database, orderId: string, raw: unknown, key: string, actor: Actor) {
  const input = tripStartInputSchema.parse(raw);
  return db.transaction(async (tx) => {
    await requireP51(tx);
    await lockPlan(tx, orderId);
    const previous = await replayCommand(tx, 'outbound.trip.open', key, { orderId, ...input }, actor, tripListSchema);
    if (previous) return previous;
    const order = await getOrder(tx, orderId);
    await assertTripOrder(tx, orderId, order);
    checkRevision(order, input);
    const active = await activeTrip(tx, orderId, true);
    if (active)
      throw new AppError('TRIP_ALREADY_OPEN', `本单第 ${active.tripNo} 趟尚未确认或取消，不能开始下一趟`, 409, {
        tripId: active.id,
        tripNo: active.tripNo,
      });
    const containerReady = await p61Ready(tx);
    const tripNo = await nextTripNo(tx, orderId);
    const containerNo = await resolveTripContainer(tx, orderId, tripNo, input.containerNo, containerReady);
    const vehicleNo = input.vehicleNo ?? order.vehicleNo;
    let vehicleId = order.vehicleId ?? null;
    if (input.vehicleNo && input.vehicleNo !== order.vehicleNo)
      vehicleId = await useVehicle(tx, order, input.vehicleNo, actor);
    const id = randomUUID();
    const openedAt = sqlDate(new Date().toISOString());
    if (containerReady)
      await tx.run(
        `INSERT INTO outbound_trips(id,order_id,trip_no,status,vehicle_no,vehicle_id,opened_by,opened_at,container_no)
         VALUES(?,?,?,'loading',?,?,?,?,?)`,
        [id, orderId, tripNo, vehicleNo, vehicleId, actor.username, openedAt, containerNo],
      );
    else
      await tx.run(
        `INSERT INTO outbound_trips(id,order_id,trip_no,status,vehicle_no,vehicle_id,opened_by,opened_at)
         VALUES(?,?,?,'loading',?,?,?,?)`,
        [id, orderId, tripNo, vehicleNo, vehicleId, actor.username, openedAt],
      );
    await audit(tx, actor, {
      action: 'outbound.trip.open',
      targetId: orderId,
      before: { revision: order.revision, activeTripId: null },
      after: { tripId: id, tripNo, vehicleNo, containerNo, status: 'loading' },
    });
    const result = await tripList(tx, orderId);
    await saveCommand(tx, 'outbound.trip.open', key, { orderId, ...input }, actor, result);
    return result;
  });
}

export async function saveTrip(
  db: Database,
  orderId: string,
  tripId: string,
  raw: unknown,
  key: string,
  actor: Actor,
) {
  const input = tripSaveInputSchema.parse(raw);
  return db.transaction(async (tx) => {
    await requireP51(tx);
    await lockPlan(tx, orderId);
    const previous = await replayCommand(
      tx,
      'outbound.trip.draft',
      key,
      { orderId, tripId, ...input },
      actor,
      tripDetailSchema,
    );
    if (previous) return previous;
    const order = await getOrder(tx, orderId);
    await assertTripOrder(tx, orderId, order);
    checkRevision(order, input);
    const trip = await loadTrip(tx, orderId, tripId, true);
    assertTripEditable(trip);
    const containerReady = await p61Ready(tx);
    const containerNo = resolveWritableContainer(input.containerNo, containerReady);
    const hasLines = input.lines !== undefined;
    const lines = input.lines ?? [];
    let status = trip.status;
    if (hasLines) {
      normalizeTripLines(order, lines);
      const anyPending = lines.some((line) => line.disposition === 'weight_pending');
      if (input.status === 'weight_pending' && !anyPending)
        throw new AppError('TRIP_NOT_READY', '没有待补重量的行，不能保存为待补重量', 422);
      status = anyPending ? 'weight_pending' : (input.status ?? 'loading');
    }
    const now = sqlDate(new Date().toISOString());
    for (const line of lines) {
      await tx.run(
        `INSERT INTO outbound_trip_lines(trip_id,order_id,line_id,disposition,packages,weight_grams,
          not_shipped_reason,version,updated_by,updated_at)
         VALUES(?,?,?,?,?,?,?,0,?,?)
         ON DUPLICATE KEY UPDATE disposition=VALUES(disposition),packages=VALUES(packages),
          weight_grams=VALUES(weight_grams),not_shipped_reason=VALUES(not_shipped_reason),
          version=version+1,updated_by=VALUES(updated_by),updated_at=VALUES(updated_at)`,
        [
          trip.id,
          orderId,
          line.lineId,
          line.disposition,
          line.actualPackages,
          line.actualWeightGrams,
          line.notShippedReason,
          actor.username,
          now,
        ],
      );
    }
    if (hasLines) await tx.run('UPDATE outbound_trips SET status=? WHERE id=?', [status, trip.id]);
    if (containerReady && containerNo !== undefined)
      await tx.run('UPDATE outbound_trips SET container_no=? WHERE id=?', [containerNo, trip.id]);
    await audit(tx, actor, {
      action: 'outbound.trip.draft',
      targetId: orderId,
      before: { tripId: trip.id, tripNo: trip.tripNo, containerNo: trip.containerNo, status: trip.status },
      after: {
        tripId: trip.id,
        tripNo: trip.tripNo,
        containerNo: containerReady && containerNo !== undefined ? containerNo : trip.containerNo,
        status,
        lines: input.lines?.map((line) => ({
          lineId: line.lineId,
          disposition: line.disposition,
          packages: line.actualPackages,
          weightGrams: line.actualWeightGrams,
        })),
      },
    });
    const result = await tripDetail(tx, orderId, trip.id);
    await saveCommand(tx, 'outbound.trip.draft', key, { orderId, tripId, ...input }, actor, result);
    return result;
  });
}

export async function cancelTrip(
  db: Database,
  orderId: string,
  tripId: string,
  raw: unknown,
  key: string,
  actor: Actor,
) {
  const input = tripCancelInputSchema.parse(raw);
  return db.transaction(async (tx) => {
    await requireP51(tx);
    await lockPlan(tx, orderId);
    const previous = await replayCommand(
      tx,
      'outbound.trip.cancel',
      key,
      { orderId, tripId, ...input },
      actor,
      tripListSchema,
    );
    if (previous) return previous;
    const order = await getOrder(tx, orderId);
    checkRevision(order, input);
    const trip = await loadTrip(tx, orderId, tripId, true);
    assertTripEditable(trip);
    await assertTripEmpty(tx, trip);
    const now = sqlDate(new Date().toISOString());
    await tx.run(
      `UPDATE outbound_trips SET status='cancelled',cancel_reason=?,closed_by=?,closed_at=? WHERE id=?`,
      [input.reason, actor.username, now, trip.id],
    );
    await audit(tx, actor, {
      action: 'outbound.trip.cancel',
      targetId: orderId,
      before: {
        tripId: trip.id,
        tripNo: trip.tripNo,
        status: trip.status,
        vehicleNo: trip.vehicleNo,
        containerNo: trip.containerNo,
      },
      after: {
        tripId: trip.id,
        tripNo: trip.tripNo,
        containerNo: trip.containerNo,
        status: 'cancelled',
        reason: input.reason,
      },
    });
    const result = await tripList(tx, orderId);
    await saveCommand(tx, 'outbound.trip.cancel', key, { orderId, tripId, ...input }, actor, result);
    return result;
  });
}

export async function changeTripVehicle(
  db: Database,
  orderId: string,
  tripId: string,
  raw: unknown,
  key: string,
  actor: Actor,
) {
  const input = tripVehicleInputSchema.parse(raw);
  return db.transaction(async (tx) => {
    await requireP51(tx);
    await lockPlan(tx, orderId);
    const previous = await replayCommand(
      tx,
      'outbound.trip.vehicle',
      key,
      { orderId, tripId, ...input },
      actor,
      tripDetailSchema,
    );
    if (previous) return previous;
    const order = await getOrder(tx, orderId);
    await assertTripOrder(tx, orderId, order);
    checkRevision(order, input);
    const current = await loadTrip(tx, orderId, tripId);
    const containerReady = await p61Ready(tx);
    const containerGiven = input.containerNo !== undefined;
    const nextContainer = containerGiven ? normalizeContainerNo(input.containerNo) : null;
    // 旧库 + 显式非空柜号先 409（schema 优先，即使车号未变化）。
    assertTripContainerWritable(nextContainer, containerReady);
    if (input.vehicleNo === current.vehicleNo) {
      if (containerGiven)
        throw new AppError('TRIP_VEHICLE_UNCHANGED', '车号未变化，请直接修改当前趟柜号', 422);
      const unchanged = await tripDetail(tx, orderId, tripId);
      await saveCommand(tx, 'outbound.trip.vehicle', key, { orderId, tripId, ...input }, actor, unchanged);
      return unchanged;
    }
    const trip = await loadTrip(tx, orderId, tripId, true);
    assertTripEditable(trip);
    await assertTripEmpty(tx, trip);
    const vehicle = await resolveDocumentVehicle(tx, input.vehicleNo, actor);
    await recordVehicleUse(tx, vehicle.id, orderId);
    const now = sqlDate(new Date().toISOString());
    const newTripId = randomUUID();
    const newTripNo = await nextTripNo(tx, orderId);
    const cancelReason = input.reason?.trim() || `换车：${trip.vehicleNo} → ${input.vehicleNo}`;
    await tx.run(
      `UPDATE outbound_trips SET status='cancelled',cancel_reason=?,closed_by=?,closed_at=? WHERE id=?`,
      [cancelReason, actor.username, now, trip.id],
    );
    await tx.run(
      `UPDATE outbound_work_sessions SET status='closed',closed_by=?,closed_at=?,updated_at=?
       WHERE trip_id=? AND status='open'`,
      [actor.username, now, now, trip.id],
    );
    const newTripContainer = nextContainer ?? null;
    if (containerReady)
      await tx.run(
        `INSERT INTO outbound_trips(id,order_id,trip_no,status,vehicle_no,vehicle_id,opened_by,opened_at,container_no)
         VALUES(?,?,?,'loading',?,?,?,?,?)`,
        [newTripId, orderId, newTripNo, input.vehicleNo, vehicle.id, actor.username, now, newTripContainer],
      );
    else
      await tx.run(
        `INSERT INTO outbound_trips(id,order_id,trip_no,status,vehicle_no,vehicle_id,opened_by,opened_at)
         VALUES(?,?,?,'loading',?,?,?,?)`,
        [newTripId, orderId, newTripNo, input.vehicleNo, vehicle.id, actor.username, now],
      );
    await tx.run('UPDATE outbound_orders SET vehicle_no=?,vehicle_id=?,revision=revision+1 WHERE id=?', [
      input.vehicleNo,
      vehicle.id,
      orderId,
    ]);
    await tx.run(
      `INSERT INTO outbound_trip_vehicle_changes(id,trip_id,order_id,old_vehicle_no,new_vehicle_no,
        old_vehicle_id,new_vehicle_id,reason,changed_by,changed_at) VALUES(?,?,?,?,?,?,?,?,?,?)`,
      [
        randomUUID(),
        trip.id,
        orderId,
        trip.vehicleNo,
        input.vehicleNo,
        trip.vehicleId,
        vehicle.id,
        input.reason ?? null,
        actor.username,
        now,
      ],
    );
    await audit(tx, actor, {
      action: 'outbound.trip.vehicle-change',
      targetId: orderId,
      before: {
        tripId: trip.id,
        tripNo: trip.tripNo,
        vehicleNo: trip.vehicleNo,
        oldContainerNo: trip.containerNo,
      },
      after: {
        tripId: newTripId,
        tripNo: newTripNo,
        oldTripId: trip.id,
        oldTripNo: trip.tripNo,
        vehicleNo: input.vehicleNo,
        containerNo: newTripContainer,
        oldVehicleNo: trip.vehicleNo,
        status: 'loading',
        reason: input.reason ?? null,
      },
    });
    const result = await tripDetail(tx, orderId, newTripId);
    await saveCommand(tx, 'outbound.trip.vehicle', key, { orderId, tripId, ...input }, actor, result);
    return result;
  });
}

/** 确认成功后把本趟草稿固化为最终四态，供趟次详情追溯。 */
export async function recordConfirmedTripLines(
  db: Database,
  tripId: string,
  orderId: string,
  lines: Array<{
    lineId: string;
    disposition: string;
    actualPackages: number;
    actualWeightGrams: number;
    notShippedReason: string | null;
  }>,
  actor: Actor,
): Promise<void> {
  const now = sqlDate(new Date().toISOString());
  for (const line of lines) {
    await db.run(
      `INSERT INTO outbound_trip_lines(trip_id,order_id,line_id,disposition,packages,weight_grams,
        not_shipped_reason,version,updated_by,updated_at)
       VALUES(?,?,?,?,?,?,?,0,?,?)
       ON DUPLICATE KEY UPDATE disposition=VALUES(disposition),packages=VALUES(packages),
        weight_grams=VALUES(weight_grams),not_shipped_reason=VALUES(not_shipped_reason),
        version=version+1,updated_by=VALUES(updated_by),updated_at=VALUES(updated_at)`,
      [
        tripId,
        orderId,
        line.lineId,
        line.disposition,
        line.actualPackages,
        line.actualWeightGrams,
        line.notShippedReason,
        actor.username,
        now,
      ],
    );
  }
}
