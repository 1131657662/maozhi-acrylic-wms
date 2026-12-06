import { randomUUID } from 'node:crypto';
import {
  tripDateCorrectionInputSchema,
  tripDateCorrectionSchema,
  tripDateCorrectionText,
  type TripDateCorrection,
  type TripDateCorrectionHistory,
} from '@wms/contracts';
import type { Database } from '../../db/mysql.ts';
import { isoDate, sqlDate } from '../../db/dates.ts';
import { p51Ready, p52Ready } from '../../db/schema-support.ts';
import { AppError, ensure } from '../../shared/errors.ts';
import { audit, type Actor } from '../../shared/audit.ts';
import { replayCommand, saveCommand } from '../../shared/idempotency.ts';
import { lockInventoryWriter } from '../inventory/operation.ts';
import { outboundTripEffectiveDate, syncTripEffectiveDate } from '../inventory/effective-date.ts';
import { assertPeriodsOpen } from '../accounting-periods/guard.ts';
import { assertWarehouseOpen } from '../stocktake/window.ts';
import { validateBusinessDate } from '../business-date/policy.ts';
import { loadTrip } from './policy.ts';

export interface TripDateCorrectionCommand {
  orderId: string;
  tripId: string;
  input: unknown;
  key: string;
  actor: Actor;
}

export async function requireP52TripDates(db: Database): Promise<void> {
  if (!(await p52Ready(db))) throw new AppError('SCHEMA_NOT_MIGRATED', tripDateCorrectionText.notMigrated, 409);
}

function recordOf(row: Record<string, unknown>): TripDateCorrection {
  return tripDateCorrectionSchema.parse({
    id: String(row.id),
    orderId: String(row.orderId),
    tripId: String(row.tripId),
    tripNo: Number(row.tripNo),
    seq: Number(row.seq),
    beforeDate: String(row.beforeDate),
    afterDate: String(row.afterDate),
    reason: String(row.reason),
    actor: String(row.actor),
    createdAt: isoDate(row.createdAt),
  });
}

async function recordsFor(db: Database, tripId: string): Promise<TripDateCorrection[]> {
  const rows = await db.all(
    `SELECT c.id,c.order_id AS orderId,c.trip_id AS tripId,t.trip_no AS tripNo,c.seq,
      c.before_date AS beforeDate,c.after_date AS afterDate,c.reason,c.actor,c.created_at AS createdAt
     FROM outbound_trip_date_corrections c
     JOIN outbound_trips t ON t.id=c.trip_id
     WHERE c.trip_id=? ORDER BY c.seq`,
    [tripId],
  );
  return rows.map(recordOf);
}

export async function readTripDateCorrections(
  db: Database,
  orderId: string,
  tripId: string,
): Promise<TripDateCorrectionHistory> {
  await requireP52TripDates(db);
  const trip = await loadTrip(db, orderId, tripId);
  const order = await db.get('SELECT status,source_del_flag AS sourceDelFlag FROM outbound_orders WHERE id=?', [
    orderId,
  ]);
  const records = await recordsFor(db, tripId);
  let effective = trip.businessDate;
  for (const [index, record] of records.entries()) {
    ensure(
      record.seq === index + 1 && record.beforeDate === effective,
      'TRIP_DATE_CORRECTION_CHAIN_INVALID',
      '趟级业务日期更正链不一致，请核查记录',
    );
    effective = record.afterDate;
  }
  const blockedReason =
    !order || Number(order.sourceDelFlag) !== 0 || ['cancelled', 'voided'].includes(String(order.status))
      ? tripDateCorrectionText.orderClosed
      : trip.status !== 'confirmed'
        ? tripDateCorrectionText.notCorrectable
        : effective === null
          ? tripDateCorrectionText.missingDate
          : null;
  return {
    tripId: trip.id,
    tripNo: trip.tripNo,
    businessDate: trip.businessDate,
    effectiveBusinessDate: effective,
    revision: records.length,
    allowed: blockedReason === null,
    blockedReason,
    records,
  };
}

/** 多趟出库的单据级日期更正必须 422；旧库（未 053）保持原行为。 */
export async function assertDocumentDateCorrectionTripLevel(db: Database, orderId: string): Promise<void> {
  if (!(await p51Ready(db))) return;
  const row = await db.get('SELECT COUNT(*) AS total FROM outbound_trips WHERE order_id=?', [orderId]);
  const tripCount = Number(row?.total ?? 0);
  if (tripCount >= 2)
    throw new AppError('TRIP_LEVEL_DATE_CORRECTION_REQUIRED', tripDateCorrectionText.documentLevelRequired, 422, {
      orderId,
      tripCount,
    });
}

/**
 * 单趟出库兼容路径：文档级日期更正仍写 document_date_corrections，
 * 同时给该唯一已确认趟追加一条趟级更正链，使趟有效业务日/月单读取与整单兼容一致。
 * 只在 p51 可用且恰好一趟已确认时返回；其他情况不影响原整单行为。
 */
export async function mirrorDocumentDateCorrection(
  db: Database,
  input: { orderId: string; afterDate: string; reason: string; actor: Actor },
): Promise<{ id: string; seq: number; beforeDate: string } | null> {
  // 旧库（053/未 054）：只走原有整单日期更正，不补趟级链，也不访问 054 表。
  if (!(await p51Ready(db)) || !(await p52Ready(db))) return null;
  const trips = await db.all('SELECT id,status FROM outbound_trips WHERE order_id=?', [input.orderId]);
  if (trips.length !== 1 || String(trips[0]!.status) !== 'confirmed') return null;
  const tripId = String(trips[0]!.id);
  const beforeDate = await outboundTripEffectiveDate(db, tripId);
  if (!beforeDate) return null;
  if (beforeDate === input.afterDate) return null;
  const seq = Number(
    (await db.get('SELECT COALESCE(MAX(seq),0)+1 AS seq FROM outbound_trip_date_corrections WHERE trip_id=?', [tripId]))
      ?.seq,
  );
  const id = randomUUID();
  const reason = input.reason.trim().length >= 2 ? input.reason.trim() : '整单日期更正';
  await db.run(
    `INSERT INTO outbound_trip_date_corrections
     (id,trip_id,order_id,seq,before_date,after_date,reason,actor,created_at)
     VALUES(?,?,?,?,?,?,?,?,UTC_TIMESTAMP(3))`,
    [id, tripId, input.orderId, seq, beforeDate, input.afterDate, reason, input.actor.username],
  );
  return { id, seq, beforeDate };
}

/**
 * 只改该趟有效业务日期与该趟确认流水 effective_date：
 * 不写 outbound_trips/ outbound_shipments.business_date，不改数量/车号/客户/其他趟/已生成月单。
 */
export async function createTripDateCorrection(
  db: Database,
  command: TripDateCorrectionCommand,
): Promise<TripDateCorrection> {
  const input = tripDateCorrectionInputSchema.parse(command.input);
  await requireP52TripDates(db);
  return db.transaction(async (tx) => {
    await lockInventoryWriter(tx);
    const order = await tx.get(
      `SELECT id,order_no AS orderNo,status,source_del_flag AS sourceDelFlag,
        warehouse_code AS warehouseCode
       FROM outbound_orders WHERE id=? FOR UPDATE`,
      [command.orderId],
    );
    if (!order || Number(order.sourceDelFlag) !== 0) throw new AppError('NOT_FOUND', '出库单不存在', 404);
    const trip = await loadTrip(tx, command.orderId, command.tripId, true);
    const payload = { orderId: command.orderId, tripId: command.tripId, ...input };
    const replay = await replayCommand(
      tx,
      'outbound-trip.date-correction',
      command.key,
      payload,
      command.actor,
      tripDateCorrectionSchema,
    );
    if (replay) return replay;
    if (trip.status !== 'confirmed')
      throw new AppError('TRIP_NOT_CORRECTABLE', tripDateCorrectionText.notCorrectable, 422, {
        tripId: trip.id,
        tripNo: trip.tripNo,
        status: trip.status,
      });
    if (['cancelled', 'voided'].includes(String(order.status)))
      throw new AppError('TRIP_NOT_CORRECTABLE', tripDateCorrectionText.orderClosed, 422, {
        orderId: command.orderId,
      });
    const shipment = await tx.get(
      'SELECT id,business_date AS businessDate,operation_id AS operationId FROM outbound_shipments WHERE trip_id=?',
      [trip.id],
    );
    if (!shipment)
      throw new AppError('TRIP_NOT_CORRECTABLE', '该趟缺少确认发货记录，不能更正业务日期', 422, {
        tripId: trip.id,
      });
    const beforeDate = (await outboundTripEffectiveDate(tx, trip.id)) ?? trip.businessDate;
    if (!beforeDate)
      throw new AppError('TRIP_NOT_CORRECTABLE', tripDateCorrectionText.missingDate, 422, { tripId: trip.id });
    const validated = validateBusinessDate({
      businessDate: input.businessDate,
      backdateConfirmed: input.backdateConfirmed,
    });
    if (validated.businessDate === beforeDate)
      throw new AppError('TRIP_DATE_UNCHANGED', tripDateCorrectionText.dateUnchanged, 422, {
        tripId: trip.id,
        businessDate: beforeDate,
      });
    await assertWarehouseOpen(tx, String(order.warehouseCode));
    // 移出/移入任一已关账月都 409；零写入由事务回滚保证。
    await assertPeriodsOpen(tx, [beforeDate, validated.businessDate]);
    const seq = Number(
      (
        await tx.get('SELECT COALESCE(MAX(seq),0)+1 AS seq FROM outbound_trip_date_corrections WHERE trip_id=?', [
          trip.id,
        ])
      )?.seq,
    );
    const record = tripDateCorrectionSchema.parse({
      id: randomUUID(),
      orderId: command.orderId,
      tripId: trip.id,
      tripNo: trip.tripNo,
      seq,
      beforeDate,
      afterDate: validated.businessDate,
      reason: input.reason,
      actor: command.actor.username,
      createdAt: new Date().toISOString(),
    });
    await tx.run(
      `INSERT INTO outbound_trip_date_corrections
       (id,trip_id,order_id,seq,before_date,after_date,reason,actor,created_at)
       VALUES(?,?,?,?,?,?,?,?,?)`,
      [
        record.id,
        record.tripId,
        record.orderId,
        record.seq,
        record.beforeDate,
        record.afterDate,
        record.reason,
        record.actor,
        sqlDate(record.createdAt),
      ],
    );
    const journalRows = await syncTripEffectiveDate(tx, trip.id, validated.businessDate);
    await audit(tx, command.actor, {
      action: 'outbound-trip.date-correction',
      targetId: command.orderId,
      before: {
        tripId: trip.id,
        tripNo: trip.tripNo,
        businessDate: record.beforeDate,
        shipmentBusinessDate: shipment.businessDate,
      },
      after: {
        tripId: trip.id,
        tripNo: trip.tripNo,
        businessDate: record.afterDate,
        reason: record.reason,
        tripCorrectionId: record.id,
        seq: record.seq,
        journalRows,
        orderNo: order.orderNo,
        statementHint: '如需更新已出月单，请生成该月更正版',
      },
    });
    await saveCommand(tx, 'outbound-trip.date-correction', command.key, payload, command.actor, record);
    return record;
  });
}
