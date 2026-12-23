import { randomUUID } from 'node:crypto';
import {
  pendingItemAssignSchema,
  pendingItemInputSchema,
  pendingItemListSchema,
  pendingItemRevokeSchema,
  pendingItemSchema,
  type PendingItem,
} from '@wms/contracts';
import type { Database } from '../../db/mysql.ts';
import { isoDate, sqlDate } from '../../db/dates.ts';
import { AppError, ensure } from '../../shared/errors.ts';
import { lockPlan } from '../../shared/command.ts';
import { replayCommand, saveCommand } from '../../shared/idempotency.ts';
import { audit, type Actor } from '../../shared/audit.ts';
import { activeProduct } from '../master-data/catalogs.ts';
import { requireInventoryProduct } from '../inventory/posting.ts';
import { barcodeEntry } from '../scan-workbench/catalog.ts';
import { getOrder } from './repository.ts';
import {
  assertBarcodeOwnedElsewhere,
  ensureActiveTripForOrder,
  loadTrip,
  requireP51,
  type TripRow,
} from '../trips/policy.ts';
import { pendingReviewMap } from '../scan/review.ts';
import { resolveSubjectReviewMarks } from '../scan/review-actions.ts';
import { p51Ready } from '../../db/schema-support.ts';

const itemSelect = `SELECT id,order_id AS orderId,trip_id AS tripId,owner_code AS ownerCode,
  product_code AS productCode,product_id AS productId,product_name_snapshot AS productName,
  product_model_snapshot AS productModel,measure_mode AS measureMode,batch_id AS batchId,
  batch_no AS batchNo,NULLIF(grade,'') AS grade,barcode,unit_weight_grams AS unitWeightGrams,
  pieces,weight_grams AS weightGrams,status,assigned_line_id AS assignedLineId,assigned_by AS assignedBy,
  assigned_at AS assignedAt,client_key AS clientKey,source,entry_method AS entryMethod,
  created_by AS createdBy,created_at AS createdAt,revoked_by AS revokedBy,revoked_at AS revokedAt,
  revoke_reason AS revokeReason FROM outbound_pending_items`;

function mapItem(row: Record<string, unknown>): PendingItem {
  return pendingItemSchema.parse({
    id: String(row.id),
    orderId: String(row.orderId),
    tripId: String(row.tripId),
    ownerCode: String(row.ownerCode),
    productCode: String(row.productCode),
    productId: String(row.productId),
    productName: String(row.productName),
    productModel: row.productModel == null ? null : String(row.productModel),
    measureMode: String(row.measureMode),
    batchId: row.batchId == null ? null : String(row.batchId),
    batchNo: row.batchNo == null ? null : String(row.batchNo),
    grade: row.grade == null ? null : String(row.grade),
    barcode: row.barcode == null ? null : String(row.barcode),
    unitWeightGrams: Number(row.unitWeightGrams),
    pieces: Number(row.pieces),
    weightGrams: Number(row.weightGrams),
    status: String(row.status),
    assignedLineId: row.assignedLineId == null ? null : String(row.assignedLineId),
    assignedBy: row.assignedBy == null ? null : String(row.assignedBy),
    assignedAt: row.assignedAt == null ? null : isoDate(row.assignedAt),
    clientKey: row.clientKey == null ? null : String(row.clientKey),
    source: String(row.source),
    entryMethod: String(row.entryMethod),
    createdBy: String(row.createdBy),
    createdAt: isoDate(row.createdAt),
    revokedBy: row.revokedBy == null ? null : String(row.revokedBy),
    revokedAt: row.revokedAt == null ? null : isoDate(row.revokedAt),
    revokeReason: row.revokeReason == null ? null : String(row.revokeReason),
  });
}

async function item(db: Database, tripId: string, itemId: string): Promise<PendingItem> {
  const row = await db.get(`${itemSelect} WHERE id=? AND trip_id=?`, [itemId, tripId]);
  if (!row) throw new AppError('PENDING_ITEM_NOT_FOUND', '待归行不存在', 404);
  return mapItem(row);
}

async function assertTripOpen(db: Database, orderId: string, tripId: string): Promise<TripRow> {
  const trip = await loadTrip(db, orderId, tripId, true);
  ensure(
    ['loading', 'weight_pending'].includes(trip.status),
    'TRIP_NOT_OPEN',
    '本趟已确认或取消，不能登记/调整待归行',
  );
  return trip;
}

async function assertNoDuplicate(
  db: Database,
  orderId: string,
  ownerCode: string,
  barcode: string | null,
): Promise<void> {
  if (!barcode) return;
  const pending = await db.get(
    `SELECT id,product_code AS productCode FROM outbound_pending_items
     WHERE order_id=? AND barcode=? AND status IN ('pending','assigned') LIMIT 1 FOR UPDATE`,
    [orderId, barcode],
  );
  if (pending)
    throw new AppError('PACKAGE_ALREADY_COUNTED', '该包已登记在本单待归行，不能重复登记', 409, {
      barcode,
      pendingItemId: String(pending.id),
    });
  const work = await db.get(
    "SELECT id FROM outbound_work_items WHERE order_id=? AND barcode=? AND status='active' LIMIT 1 FOR UPDATE",
    [orderId, barcode],
  );
  if (work) throw new AppError('PACKAGE_ALREADY_COUNTED', '该包已登记在本单作业清单', 409, { barcode });
  await assertBarcodeOwnedElsewhere(db, orderId, ownerCode, barcode);
}

export async function listPendingItems(db: Database, orderId: string, tripId: string) {
  await requireP51(db);
  await loadTrip(db, orderId, tripId);
  const rows = await db.all(
    `${itemSelect} WHERE order_id=? AND trip_id=? ORDER BY created_at,id`,
    [orderId, tripId],
  );
  const rawItems = rows.map(mapItem);
  const reviews = await pendingReviewMap(
    db,
    'job_item',
    rawItems.map((entry) => entry.id),
  );
  const items = rawItems.map((entry) => {
    const review = reviews.get(entry.id);
    return review
      ? { ...entry, reviewStatus: 'pending' as const, reviewReasons: review.reasons }
      : entry;
  });
  const totals = new Map<
    string,
    {
      productCode: string;
      productName: string;
      pendingPieces: number;
      pendingWeightGrams: number;
      assignedPieces: number;
      assignedWeightGrams: number;
    }
  >();
  for (const entry of items) {
    if (entry.status === 'revoked' || entry.reviewStatus === 'pending') continue;
    const total =
      totals.get(entry.productCode) ??
      {
        productCode: entry.productCode,
        productName: entry.productName,
        pendingPieces: 0,
        pendingWeightGrams: 0,
        assignedPieces: 0,
        assignedWeightGrams: 0,
      };
    if (entry.status === 'pending') {
      total.pendingPieces += entry.pieces;
      total.pendingWeightGrams += entry.weightGrams;
    } else {
      total.assignedPieces += entry.pieces;
      total.assignedWeightGrams += entry.weightGrams;
    }
    totals.set(entry.productCode, total);
  }
  return pendingItemListSchema.parse({ items, totals: [...totals.values()] });
}

export async function addPendingItem(
  db: Database,
  orderId: string,
  tripId: string,
  raw: unknown,
  key: string,
  actor: Actor,
) {
  const input = pendingItemInputSchema.parse(raw);
  return db.transaction(async (tx) => {
    await requireP51(tx);
    await lockPlan(tx, orderId);
    const previous = await replayCommand(
      tx,
      'outbound.pending-item.add',
      key,
      { orderId, tripId, ...input },
      actor,
      pendingItemSchema,
    );
    if (previous) return previous;
    if (input.clientKey) {
      const existing = await tx.get(
        `${itemSelect} WHERE order_id=? AND trip_id=? AND client_key=?`,
        [orderId, tripId, input.clientKey],
      );
      if (existing) return mapItem(existing);
    }
    const order = await getOrder(tx, orderId);
    ensure(order.ownerCode, 'OWNER_MISSING', '出库单缺少货主，不能登记待归行');
    await assertTripOpen(tx, orderId, tripId);
    ensure(
      ['open', 'partially_shipped'].includes(order.status),
      'PLAN_CLOSED',
      '单据已结单，不能登记待归行',
    );
    if (order.lines.some((line) => line.productCode === input.productCode))
      throw new AppError('PENDING_ITEM_PRODUCT_IN_PLAN', '该商品已在正式计划中，请直接在对应计划行登记', 422);
    const product = await activeProduct(tx, input.productCode, order.ownerCode);
    await requireInventoryProduct(tx, product.code);
    if (input.barcode && input.pieces !== 1)
      throw new AppError('PENDING_ITEM_PIECES_INVALID', '有包装条码时一件对应一包，件数必须为 1', 422);
    if (!input.barcode && input.unitWeightGrams == null)
      throw new AppError('PENDING_ITEM_WEIGHT_REQUIRED', '无包装条码时必须填写单件重量', 422);
    const catalog = input.barcode
      ? await barcodeEntry(tx, input.barcode, product.code, { orderOwnerCode: order.ownerCode })
      : null;
    if (catalog && input.unitWeightGrams != null && input.unitWeightGrams !== catalog.weightGrams)
      throw new AppError('PENDING_ITEM_WEIGHT_MISMATCH', '提交的单件重量与当前货主目录该完整码的参考重量不一致', 422, {
        barcode: input.barcode,
        catalogWeightGrams: catalog.weightGrams,
        submittedWeightGrams: input.unitWeightGrams,
      });
    const unitWeightGrams = catalog ? catalog.weightGrams : input.unitWeightGrams!;
    if (!Number.isInteger(unitWeightGrams) || unitWeightGrams <= 0 || unitWeightGrams % 100 !== 0)
      throw new AppError('PENDING_ITEM_WEIGHT_INVALID', '单件重量必须是 100 克的整数倍且大于 0', 422);
    await assertNoDuplicate(tx, orderId, order.ownerCode, input.barcode);
    const meta = await tx.get('SELECT model FROM master_products WHERE code=?', [product.code]);
    const id = randomUUID();
    const now = sqlDate(new Date().toISOString());
    await tx.run(
      `INSERT INTO outbound_pending_items(id,order_id,trip_id,owner_code,product_code,product_id,
        product_name_snapshot,product_model_snapshot,measure_mode,batch_no,grade,barcode,unit_weight_grams,
        pieces,weight_grams,client_key,source,entry_method,status,created_by,created_at)
       VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,'pending',?,?)`,
      [
        id,
        orderId,
        tripId,
        order.ownerCode,
        product.code,
        product.id,
        product.name,
        meta?.model == null ? null : String(meta.model),
        input.measureMode,
        input.batchNo,
        input.grade,
        input.barcode,
        unitWeightGrams,
        input.pieces,
        unitWeightGrams * input.pieces,
        input.clientKey,
        actor.channel ?? 'web',
        input.entryMethod ?? (input.barcode ? 'scan' : 'manual'),
        actor.username,
        now,
      ],
    );
    const created = await item(tx, tripId, id);
    await audit(tx, actor, {
      action: 'outbound.pending-item.add',
      targetId: orderId,
      before: { tripId },
      after: {
        pendingItemId: id,
        productCode: product.code,
        barcode: input.barcode,
        pieces: input.pieces,
        weightGrams: unitWeightGrams * input.pieces,
      },
    });
    await saveCommand(tx, 'outbound.pending-item.add', key, { orderId, tripId, ...input }, actor, created);
    return created;
  });
}

export async function assignPendingItem(
  db: Database,
  orderId: string,
  tripId: string,
  itemId: string,
  raw: unknown,
  key: string,
  actor: Actor,
) {
  const input = pendingItemAssignSchema.parse(raw);
  return db.transaction(async (tx) => {
    await requireP51(tx);
    await lockPlan(tx, orderId);
    const previous = await replayCommand(
      tx,
      'outbound.pending-item.assign',
      key,
      { orderId, tripId, itemId, ...input },
      actor,
      pendingItemSchema,
    );
    if (previous) return previous;
    await assertTripOpen(tx, orderId, tripId);
    const before = await item(tx, tripId, itemId);
    if (before.orderId !== orderId) throw new AppError('PENDING_ITEM_NOT_FOUND', '待归行不属于本单', 404);
    if (before.status === 'revoked') throw new AppError('PENDING_ITEM_REVOKED', '该待归行已撤回', 409);
    if (before.status === 'assigned' && before.assignedLineId === input.lineId) return before;
    if (before.status === 'assigned')
      throw new AppError('PENDING_ITEM_ALREADY_ASSIGNED', '该待归行已归入其他行，请先撤回后重新登记', 409);
    const line = await tx.get(
      `SELECT id,product_code AS productCode,product_id AS productId,owner_code AS ownerCode,
         measure_mode AS measureMode,batch_no_snapshot AS batchNo,grade
       FROM outbound_lines
       WHERE id=? AND order_id=? AND source_del_flag=0`,
      [input.lineId, orderId],
    );
    if (!line) throw new AppError('LINE_NOT_IN_PLAN', '目标行不属于当前出库单', 422);
    const lineId = String(line.id);
    if (String(line.productCode) !== before.productCode || String(line.ownerCode) !== before.ownerCode)
      throw new AppError('PENDING_ITEM_LINE_MISMATCH', '目标行商品或货主与待归行不一致', 422);
    // P24：设备提交的选桶/件重信息须与当前行计量方式、批号、等级一致；不一致拒绝并保留待归行。
    const lineMode = String(line.measureMode ?? 'package_tonne') === 'piece_weight' ? 'piece_weight' : 'package_tonne';
    if (lineMode !== before.measureMode)
      throw new AppError('PENDING_ITEM_LINE_MISMATCH', '目标行计量方式与待归行不一致', 422, {
        lineMeasureMode: lineMode,
        itemMeasureMode: before.measureMode,
      });
    const lineBatchNo = line.batchNo == null ? null : String(line.batchNo);
    const lineGrade = line.grade == null || String(line.grade) === '' ? null : String(line.grade);
    if (before.batchNo != null && lineBatchNo !== null && before.batchNo !== lineBatchNo)
      throw new AppError('PENDING_ITEM_LINE_MISMATCH', '目标行批号与待归行不一致', 422, {
        lineBatchNo,
        itemBatchNo: before.batchNo,
      });
    if (before.grade != null && lineGrade !== null && before.grade !== lineGrade)
      throw new AppError('PENDING_ITEM_LINE_MISMATCH', '目标行等级与待归行不一致', 422, {
        lineGrade,
        itemGrade: before.grade,
      });
    const closure = await tx.get('SELECT id FROM outbound_line_closures WHERE line_id=?', [lineId]);
    if (closure)
      throw new AppError('LINE_ALREADY_CLOSED', '这行已结束待发。请核对商品规格，另选符合条件的计划行。', 409);
    const now = sqlDate(new Date().toISOString());
    await tx.run(
      `UPDATE outbound_pending_items SET status='assigned',assigned_line_id=?,assigned_by=?,assigned_at=?
       WHERE id=?`,
      [lineId, actor.username, now, itemId],
    );
    // P24：待归行归入正式行视为已处理，自动关闭其待核对标记（保留归行留痕）。
    await resolveSubjectReviewMarks(tx, {
      subjectKind: 'job_item',
      subjectId: itemId,
      orderId,
      actor,
      note: '待归行已归入正式行',
    });
    const after = await item(tx, tripId, itemId);
    await audit(tx, actor, {
      action: 'outbound.pending-item.assign',
      targetId: orderId,
      before: { pendingItemId: itemId, status: before.status },
      after: {
        pendingItemId: itemId,
        status: 'assigned',
        lineId,
        barcode: before.barcode,
        productCode: before.productCode,
        pieces: before.pieces,
        weightGrams: before.weightGrams,
        assignedBy: actor.username,
      },
    });
    await saveCommand(tx, 'outbound.pending-item.assign', key, { orderId, tripId, itemId, ...input }, actor, after);
    return after;
  });
}

/**
 * 设备临时换规格：tripId 传 `active` 时按当前活动趟解析。
 * open 单无活动趟自动开一趟；已部分发货但无进行中趟次 → TRIP_NOT_OPEN；多个活动趟 → TRIP_AMBIGUOUS。
 */
export async function resolveActiveTripForPending(
  db: Database,
  orderId: string,
  tripParam: string,
  actor: Actor,
  options: { create?: boolean } = {},
): Promise<string> {
  if (tripParam !== 'active') return tripParam;
  await requireP51(db);
    if (!(await p51Ready(db)))
      throw new AppError('SCHEMA_NOT_MIGRATED', '当前系统版本暂不支持趟次与临时登记，请联系系统维护人员。', 409);
  const active = await db.all(
    "SELECT id FROM outbound_trips WHERE order_id=? AND status IN ('loading','weight_pending')",
    [orderId],
  );
  if (active.length > 1)
    throw new AppError('TRIP_AMBIGUOUS', '当前单据存在多个进行中的趟次，请刷新后重试', 409);
  if (active.length === 1) return String(active[0]!.id);
  const order = await db.get('SELECT status,source_id AS sourceId,vehicle_no AS vehicleNo,vehicle_id AS vehicleId FROM outbound_orders WHERE id=?', [
    orderId,
  ]);
  if (!order) throw new AppError('NOT_FOUND', '出库计划不存在', 404);
  if (options.create === false) return '';
  if (order.sourceId != null) throw new AppError('LEGACY_ORDER', '历史出库单只读，不能登记待归行', 409);
  if (String(order.status) !== 'open')
    throw new AppError('TRIP_NOT_OPEN', '当前没有进行中的趟次，不能登记待归行', 409);
  const trip = await ensureActiveTripForOrder(db, orderId, actor);
  return trip.id;
}

export async function revokePendingItem(
  db: Database,
  orderId: string,
  tripId: string,
  itemId: string,
  raw: unknown,
  key: string,
  actor: Actor,
) {
  const input = pendingItemRevokeSchema.parse(raw ?? {});
  return db.transaction(async (tx) => {
    await requireP51(tx);
    await lockPlan(tx, orderId);
    const previous = await replayCommand(
      tx,
      'outbound.pending-item.revoke',
      key,
      { orderId, tripId, itemId, ...input },
      actor,
      pendingItemSchema,
    );
    if (previous) return previous;
    await assertTripOpen(tx, orderId, tripId);
    const before = await item(tx, tripId, itemId);
    if (before.orderId !== orderId) throw new AppError('PENDING_ITEM_NOT_FOUND', '待归行不属于本单', 404);
    if (before.status === 'revoked') return before;
    await tx.run(
      `UPDATE outbound_pending_items SET status='revoked',revoked_by=?,revoked_at=?,revoke_reason=?
       WHERE id=?`,
      [actor.username, sqlDate(new Date().toISOString()), input.reason, itemId],
    );
    // P24：待归行撤回失效后自动关闭其待核对标记。
    await resolveSubjectReviewMarks(tx, {
      subjectKind: 'job_item',
      subjectId: itemId,
      orderId,
      actor,
      note: '待归行已撤回',
    });
    const after = await item(tx, tripId, itemId);
    await audit(tx, actor, {
      action: 'outbound.pending-item.revoke',
      targetId: orderId,
      before: { pendingItemId: itemId, status: before.status },
      after: { pendingItemId: itemId, status: 'revoked', reason: input.reason },
    });
    await saveCommand(tx, 'outbound.pending-item.revoke', key, { orderId, tripId, itemId, ...input }, actor, after);
    return after;
  });
}

/** 确认本趟前：所有待归行必须已归行或已撤回，且归入行不得本趟未装。 */
export async function assertTripPendingResolved(
  db: Database,
  tripId: string,
  lines: Array<{ lineId: string; disposition: string }>,
): Promise<void> {
  const pending = await db.all(
    `SELECT id,product_code AS productCode,status,assigned_line_id AS lineId
     FROM outbound_pending_items WHERE trip_id=? AND status IN ('pending','assigned')`,
    [tripId],
  );
  const unresolved = pending.filter((row) => String(row.status) === 'pending');
  if (unresolved.length)
    throw new AppError('PENDING_ITEMS_UNASSIGNED', '本趟仍有未归行的待归行，请先改计划并归行或撤回', 422, {
      items: unresolved.map((row) => ({ id: String(row.id), productCode: String(row.productCode) })),
    });
  const notShipped = new Set(
    lines.filter((line) => line.disposition === 'not_shipped').map((line) => line.lineId),
  );
  const conflict = pending.filter((row) => row.lineId != null && notShipped.has(String(row.lineId)));
  if (conflict.length)
    throw new AppError(
      'PENDING_ITEMS_NOT_SHIPPED',
      '有临时登记的货物对应了“本趟未装”的明细。请核对实际装车情况，更正对应明细或撤回登记。',
      422,
      {
      items: conflict.map((row) => ({ id: String(row.id), productCode: String(row.productCode) })),
    });
}
