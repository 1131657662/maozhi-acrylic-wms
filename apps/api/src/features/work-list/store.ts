import { z } from 'zod';
import {
  workListSchema,
  type WorkList,
  type WorkListLine,
  type WorkListOrder,
  type WorkListSession,
} from '@wms/contracts';
import type { Database } from '../../db/mysql.ts';
import { isoDate } from '../../db/dates.ts';
import { decimalToGrams } from '../../db/weight.ts';
import { AppError } from '../../shared/errors.ts';
import { p51Ready } from '../../db/schema-support.ts';
import { pendingReviewMap } from '../scan/review.ts';
import { readWorkListConfirmed, readWorkListContext, unmatchedConfirmed } from './confirmed.ts';

export const workOrderRowSchema = z.object({
  id: z.string(),
  orderNo: z.string(),
  status: z.string(),
  ownerCode: z.string(),
  ownerName: z.string().nullable(),
  warehouseCode: z.string(),
  warehouseName: z.string(),
  customerName: z.string(),
  vehicleNo: z.string(),
  sourceId: z.string().nullable(),
});

export const workLineRowSchema = z.object({
  id: z.string(),
  productId: z.string(),
  productCode: z.string(),
  productName: z.string(),
  productModel: z.string().nullable(),
  contractNo: z.string().nullable(),
  memo: z.string().nullable(),
  batchId: z.uuid().nullable(),
  batchNo: z.string().nullable(),
  grade: z.string().nullable(),
  measureMode: z.enum(['package_tonne', 'piece_weight']),
  plannedPackages: z.coerce.number().int(),
  plannedWeightGrams: z.string().transform(decimalToGrams),
  linePosition: z.coerce.number().int(),
});

/** 作业会话快照：version 是整单保存的冲突识别依据。 */
export const sessionRowSchema = z.object({
  id: z.uuid(),
  orderId: z.string(),
  tripId: z.uuid().nullable().default(null),
  tripNo: z.coerce.number().int().positive().nullable().default(null),
  tripVehicleNo: z.string().nullable().default(null),
  tripStatus: z.enum(['loading', 'weight_pending', 'confirmed', 'cancelled']).nullable().default(null),
  attemptNo: z.coerce.number().int().positive(),
  version: z.coerce.number().int().nonnegative(),
  status: z.enum(['open', 'closed']),
  createdBy: z.string(),
  createdAt: z.string().transform(isoDate),
  closedBy: z.string().nullable(),
  closedAt: z.string().transform(isoDate).nullable(),
  updatedAt: z.string().transform(isoDate),
});

export const itemRowSchema = z.object({
  id: z.uuid(),
  sessionId: z.uuid(),
  orderId: z.string(),
  lineId: z.string(),
  lineNo: z.coerce.number().int().positive(),
  ownerCode: z.string(),
  ownerName: z.string().nullable(),
  productCode: z.string(),
  productName: z.string(),
  productModel: z.string().nullable(),
  batchId: z.uuid().nullable(),
  batchNo: z.string().nullable(),
  grade: z.string().nullable(),
  barcode: z.string().nullable(),
  unitWeightGrams: z.coerce.number().int(),
  pieceCount: z.coerce.number().int(),
  weightGrams: z.coerce.number().int(),
  weightSource: z.enum(['catalog', 'line', 'manual']),
  catalogVersion: z.coerce.number().int().nullable(),
  catalogWeightGrams: z.coerce.number().int().nullable(),
  scanFactId: z.uuid().nullable(),
  source: z.enum(['web', 'pda', 'miniapp']),
  entryMethod: z.enum(['scan', 'manual', 'select']),
  status: z.enum(['active', 'revoked', 'replaced']),
  syncStatus: z.enum(['local', 'pending', 'uploaded']),
  replacesItemId: z.uuid().nullable(),
  replacedByItemId: z.uuid().nullable(),
  clientKey: z.string().nullable(),
  revokeReason: z.string().nullable(),
  recordedBy: z.string(),
  recordedAt: z.string().transform(isoDate),
  endedBy: z.string().nullable(),
  endedAt: z.string().transform(isoDate).nullable(),
  reviewStatus: z.literal('pending').nullable().optional(),
  reviewReasons: z.array(z.string()).optional(),
  reviewNote: z.string().nullable().optional(),
});

export const eventRowSchema = z.object({
  id: z.uuid(),
  action: z.enum(['session.created', 'session.closed', 'item.added', 'item.revoked', 'item.replaced', 'list.saved']),
  itemId: z.uuid().nullable(),
  actor: z.string(),
  channel: z.enum(['web', 'pda', 'miniapp']),
  detail: z.preprocess(
    (value) => (typeof value === 'string' ? JSON.parse(value) : value),
    z.record(z.string(), z.unknown()).nullable(),
  ),
  createdAt: z.string().transform(isoDate),
});

const orderSql = `SELECT id,order_no AS orderNo,status,owner_code AS ownerCode,owner_name_snapshot AS ownerName,
  warehouse_code AS warehouseCode,COALESCE(NULLIF(warehouse_name_snapshot,''),warehouse_code) AS warehouseName,
  customer_name AS customerName,COALESCE(vehicle_no,'') AS vehicleNo,source_id AS sourceId FROM outbound_orders`;
const lineSql = `SELECT id,product_id AS productId,product_code AS productCode,product_name AS productName,
  product_model_snapshot AS productModel,contract_no AS contractNo,memo,batch_id AS batchId,batch_no_snapshot AS batchNo,
  NULLIF(grade,'') AS grade,measure_mode AS measureMode,planned_packages AS plannedPackages,
  planned_weight_tonnes AS plannedWeightGrams,line_position AS linePosition FROM outbound_lines`;
const sessionSql = `SELECT id,order_id AS orderId,attempt_no AS attemptNo,version,status,
  created_by AS createdBy,created_at AS createdAt,closed_by AS closedBy,closed_at AS closedAt,
  updated_at AS updatedAt FROM outbound_work_sessions`;
export const itemSql = `SELECT id,session_id AS sessionId,order_id AS orderId,line_id AS lineId,
  line_no AS lineNo,owner_code AS ownerCode,owner_name AS ownerName,product_code AS productCode,
  product_name AS productName,product_model AS productModel,batch_id AS batchId,batch_no AS batchNo,
  NULLIF(grade,'') AS grade,barcode,unit_weight_grams AS unitWeightGrams,piece_count AS pieceCount,
  unit_weight_grams*piece_count AS weightGrams,weight_source AS weightSource,
  catalog_version AS catalogVersion,catalog_weight_grams AS catalogWeightGrams,
  scan_fact_id AS scanFactId,source,entry_method AS entryMethod,status,sync_status AS syncStatus,
  replaces_item_id AS replacesItemId,replaced_by_item_id AS replacedByItemId,client_key AS clientKey,
  revoke_reason AS revokeReason,recorded_by AS recordedBy,recorded_at AS recordedAt,
  ended_by AS endedBy,ended_at AS endedAt FROM outbound_work_items`;
const eventSql = `SELECT id,action,item_id AS itemId,actor,channel,detail_json AS detail,
  created_at AS createdAt FROM outbound_work_events`;

export async function loadOrder(db: Database, orderId: string): Promise<z.infer<typeof workOrderRowSchema>> {
  const row = await db.get(`${orderSql} WHERE id=?`, [orderId]);
  if (!row) throw new AppError('NOT_FOUND', '出库计划不存在', 404);
  return workOrderRowSchema.parse(row);
}
export async function loadLines(db: Database, orderId: string): Promise<z.infer<typeof workLineRowSchema>[]> {
  return z
    .array(workLineRowSchema)
    .parse(await db.all(`${lineSql} WHERE order_id=? AND source_del_flag=0 ORDER BY line_position,id`, [orderId]));
}
export async function loadSession(
  db: Database,
  orderId: string,
  sessionId?: string,
): Promise<z.infer<typeof sessionRowSchema> | undefined> {
  const row = sessionId
    ? await db.get(`${sessionSql} WHERE id=? AND order_id=?`, [sessionId, orderId])
    : await db.get(`${sessionSql} WHERE order_id=? ORDER BY attempt_no DESC LIMIT 1`, [orderId]);
  if (!row) return undefined;
  const session = sessionRowSchema.parse(row);
  if (!(await p51Ready(db))) return session;
  const trip = await db.get(
    `SELECT t.id AS tripId,t.trip_no AS tripNo,t.vehicle_no AS tripVehicleNo,t.status AS tripStatus
     FROM outbound_work_sessions ws
     LEFT JOIN outbound_trips t ON t.id=ws.trip_id WHERE ws.id=?`,
    [session.id],
  );
  return sessionRowSchema.parse({
    ...session,
    tripId: trip?.tripId ?? null,
    tripNo: trip?.tripNo ?? null,
    tripVehicleNo: trip?.tripVehicleNo == null ? null : String(trip.tripVehicleNo),
    tripStatus: trip?.tripStatus == null ? null : String(trip.tripStatus),
  });
}
export function lineNoOf(line: z.infer<typeof workLineRowSchema>): number {
  // outbound_lines.line_position 从 1 开始（历史行为 0），行号 = 至少第 1 行，不再 +1。
  return Math.max(line.linePosition, 1);
}
export function toWorkListLine(line: z.infer<typeof workLineRowSchema>): WorkListLine {
  return {
    id: line.id,
    lineNo: lineNoOf(line),
    productCode: line.productCode,
    productName: line.productName,
    productModel: line.productModel,
    contractNo: line.contractNo,
    memo: line.memo,
    batchId: line.batchId,
    batchNo: line.batchNo,
    grade: line.grade,
    measureMode: line.measureMode,
    plannedPackages: line.plannedPackages,
    plannedWeightGrams: line.plannedWeightGrams,
  };
}

/**
 * 读取清单快照。items 含已撤回/已替换项，events 含变更历史，供重开核对；
 * summary 只统计有效项，避免把撤回/替换件数当成本次准备发货数量。
 */
export async function readWorkList(db: Database, orderId: string, sessionId?: string): Promise<WorkList> {
  const order = await loadOrder(db, orderId);
  const lines = await loadLines(db, orderId);
  const session = await loadSession(db, orderId, sessionId);
  const context = await readWorkListContext(db, orderId);
  if (!session) {
    return workListSchema.parse({
      session: null,
      order: toWorkListOrder(order),
      lines: lines.map(toWorkListLine),
      items: [],
      events: [],
      summary: { itemCount: 0, packages: 0, weightGrams: 0, pendingReview: { itemCount: 0, packages: 0, weightGrams: 0 } },
      confirmed: unmatchedConfirmed(lines),
      context,
    });
  }
  const rawItems = z.array(itemRowSchema).parse(await db.all(`${itemSql} WHERE session_id=? ORDER BY recorded_at,id`, [session.id]));
  const reviews = await pendingReviewMap(
    db,
    'job_item',
    rawItems.map((item) => item.id),
  );
  const items = rawItems.map((item) => {
    const review = reviews.get(item.id);
    return review
      ? {
          ...item,
          reviewStatus: 'pending' as const,
          reviewReasons: review.reasons,
          reviewNote: review.note,
        }
      : item;
  });
  const events = z
    .array(eventRowSchema)
    .parse(await db.all(`${eventSql} WHERE session_id=? ORDER BY created_at,id`, [session.id]));
  const active = items.filter((item) => item.status === 'active' && item.reviewStatus !== 'pending');
  const pending = items.filter((item) => item.status === 'active' && item.reviewStatus === 'pending');
  const confirmed = await readWorkListConfirmed(db, orderId, lines, session);
  return workListSchema.parse({
    session: toWorkListSession(session),
    order: toWorkListOrder(order),
    lines: lines.map(toWorkListLine),
    items,
    events,
    summary: {
      itemCount: active.length,
      packages: active.reduce((sum, item) => sum + item.pieceCount, 0),
      weightGrams: active.reduce((sum, item) => sum + item.weightGrams, 0),
      pendingReview: {
        itemCount: pending.length,
        packages: pending.reduce((sum, item) => sum + item.pieceCount, 0),
        weightGrams: pending.reduce((sum, item) => sum + item.weightGrams, 0),
      },
    },
    confirmed,
    context,
  });
}

export function toWorkListOrder(order: z.infer<typeof workOrderRowSchema>): WorkListOrder {
  return {
    id: order.id,
    orderNo: order.orderNo,
    status: order.status,
    ownerCode: order.ownerCode,
    ownerName: order.ownerName,
    warehouseCode: order.warehouseCode,
    warehouseName: order.warehouseName,
    customerName: order.customerName,
    vehicleNo: order.vehicleNo,
  };
}
export function toWorkListSession(session: z.infer<typeof sessionRowSchema>): WorkListSession {
  return { ...session };
}
