import {
  detailSchema,
  normalizeContainerNo,
  shipmentInputSchema,
  type ShipmentInput,
  type Detail,
} from '@wms/contracts';
import type { Database } from '../../db/mysql.ts';
import type { Actor } from '../../shared/audit.ts';
import { audit } from '../../shared/audit.ts';
import { AppError } from '../../shared/errors.ts';
import { lockPlan, checkRevision } from '../../shared/command.ts';
import { replayCommand, saveCommand } from '../../shared/idempotency.ts';
import { createOperation, lockInventoryWriter } from '../inventory/operation.ts';
import { postInventory } from '../inventory/posting.ts';
import {
  createShipment,
  ensureShipmentDispositionSupported,
  shipmentStockChanges,
} from '../outbound/shipments.ts';
import { getOrder } from '../outbound/repository.ts';
import { validateBusinessDate } from '../business-date/policy.ts';
import { bucketChangesFor, outboundBucketLineMeta, validateBucketActuals } from '../outbound/bucket-actuals.ts';
import { postOutboundBuckets } from '../inventory/outbound-bucket-posting.ts';
import { assertShipmentOrder, validateOverages, remainingTotal } from './policy.ts';
import { resolveActualLines, type ResolvedActualLine } from '../outbound/actuals.ts';
import { assertTripContainerWritable, finishTrip, resolveConfirmTrip } from '../trips/policy.ts';
import { recordConfirmedTripLines } from '../trips/service.ts';
import { assertTripPendingResolved } from '../outbound/pending-items.ts';
import { p61Ready } from '../../db/schema-support.ts';

export interface ShipmentCommand {
  id: string;
  input: unknown;
  key: string;
  actor: Actor;
}
function payloadFor(id: string, input: ShipmentInput) {
  const base: unknown[] = [id, { revision: input.revision, digest: input.digest }, input.lines];
  // Preserve old /confirm keys and make both HTTP aliases replay the same command.
  const { vehicleNo, businessDate, backdateConfirmed, tripId, containerNo } = input;
  if (
    vehicleNo !== undefined ||
    businessDate !== undefined ||
    backdateConfirmed !== undefined ||
    tripId !== undefined ||
    containerNo !== undefined
  )
    base.push({ vehicleNo, businessDate, backdateConfirmed, tripId, containerNo });
  return base;
}
export async function confirmShipment(db: Database, command: ShipmentCommand) {
  const input = shipmentInputSchema.parse(command.input),
    payload = payloadFor(command.id, input);
  return db.transaction(async (tx) => {
    await lockInventoryWriter(tx);
    await lockPlan(tx, command.id);
    const previous = await replayCommand(tx, 'confirm', command.key, payload, command.actor, detailSchema);
    if (previous) return previous;
    const before = await getOrder(tx, command.id);
    checkRevision(before, input);
    await assertShipmentOrder(tx, before);
    const lines = resolveActualLines(before, input.lines);
    await ensureShipmentDispositionSupported(tx, lines);
    validateOverages(before, lines);
    const bucketMeta = await outboundBucketLineMeta(tx, before.id);
    validateBucketActuals(before, lines, bucketMeta);
    const after = await postShipment(tx, { before, input, lines, actor: command.actor, bucketMeta });
    await saveCommand(tx, 'confirm', command.key, payload, command.actor, after);
    return after;
  });
}
async function postShipment(
  tx: Database,
  context: {
    before: Detail;
    input: ShipmentInput;
    lines: ResolvedActualLine[];
    actor: Actor;
    bucketMeta: Awaited<ReturnType<typeof outboundBucketLineMeta>>;
  },
) {
  const { before, input, lines, actor, bucketMeta } = context;
  const date = validateBusinessDate(input);
  const containerReady = await p61Ready(tx);
  const requestedContainer = input.containerNo === undefined ? undefined : normalizeContainerNo(input.containerNo);
  assertTripContainerWritable(requestedContainer ?? null, containerReady);
  const trip = await resolveConfirmTrip(tx, before, input.tripId, input.vehicleNo, actor);
  // 064 的柜型列建立在 061（outbound_trips/container_no）之上；旧库未到 061 时不得 SHOW COLUMNS 缺表。
  const containerTypeReady =
    containerReady && Boolean(await tx.get("SHOW COLUMNS FROM outbound_trips LIKE 'container_type'"));
  const effectiveContainer = requestedContainer === undefined ? trip?.containerNo ?? null : requestedContainer;
  if (containerTypeReady && effectiveContainer != null && !input.containerType)
    throw new AppError('TRIP_CONTAINER_TYPE_REQUIRED', '本趟有实际柜号，确认出库前必须选择实际柜型（大柜或小柜）', 422);
  const effectiveContainerType = containerTypeReady && effectiveContainer != null ? input.containerType ?? null : null;
  const vehicleNo = input.vehicleNo ?? trip?.vehicleNo ?? before.vehicleNo;
  if (trip) await assertTripPendingResolved(tx, trip.id, lines);
  const operation = await createOperation(tx, 'outbound.confirm', before.id, '确认本次发货', actor);
  const shipmentId = await createShipment(
    tx,
    { ...before, vehicleNo, businessDate: date.businessDate },
    lines,
    operation.id,
    actor,
    trip?.id ?? null,
  );
  const aggregateChanges = shipmentStockChanges(before, lines);
  if (aggregateChanges.length) await postInventory(tx, operation, before.warehouseCode, aggregateChanges);
  await postOutboundBuckets(tx, {
    operation,
    warehouse: before.warehouseCode,
    orderId: before.id,
    changes: bucketChangesFor(before, lines, bucketMeta),
  });
  if (trip) {
    await recordConfirmedTripLines(tx, trip.id, before.id, lines, actor);
    await finishTrip(tx, trip, vehicleNo, date.businessDate, actor, effectiveContainer, containerReady,
      effectiveContainerType, containerTypeReady);
  }
  await settleStatus(tx, before.id);
  const after = await getOrder(tx, before.id);
  await audit(tx, actor, {
    action: 'outbound.confirm',
    targetId: before.id,
    before,
    after: {
      ...after,
      shipmentId,
      tripId: trip?.id ?? null,
      tripNo: trip?.tripNo ?? null,
      tripContainerNo:
        trip && containerReady
          ? requestedContainer === undefined
            ? trip.containerNo
            : requestedContainer
          : null,
      operationId: operation.id,
      businessDateConfirmation: date,
      lineDispositions: lines.map((line) => ({
        lineId: line.lineId,
        lineNo: line.lineNo,
        disposition: line.disposition,
        packages: line.actualPackages,
        weightGrams: line.actualWeightGrams,
        notShippedReason: line.notShippedReason,
      })),
    },
  });
  return after;
}
async function settleStatus(db: Database, id: string) {
  const remaining = remainingTotal(await getOrder(db, id));
  const status = remaining.packages === 0 && remaining.weightGrams === 0 ? 'confirmed' : 'partially_shipped';
  await db.run(
    'UPDATE outbound_orders SET status=?,scan_closed_at=COALESCE(scan_closed_at,UTC_TIMESTAMP(3)),revision=revision+1 WHERE id=?',
    [status, id],
  );
}
