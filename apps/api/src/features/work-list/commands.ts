import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import {
  WORK_LIST_LIMITS,
  normalizeLineGrade,
  workListCopy,
  workListSaveInputSchema,
  workListWriteResultSchema,
  workListSessionInputSchema,
  type WorkListItemInput,
  type WorkListOperation,
  type WorkListSaveInput,
} from '@wms/contracts';
import type { Database } from '../../db/mysql.ts';
import type { Actor } from '../../shared/audit.ts';
import { audit } from '../../shared/audit.ts';
import { sqlDate } from '../../db/dates.ts';
import { decimalToGrams } from '../../db/weight.ts';
import { lockPlan } from '../../shared/command.ts';
import { AppError } from '../../shared/errors.ts';
import { replayCommand, saveCommand } from '../../shared/idempotency.ts';
import { barcodeEntry } from '../scan-workbench/catalog.ts';
import { p51Ready, p53CatalogReady } from '../../db/schema-support.ts';
import { activeTrip, assertBarcodeOwnedElsewhere, ensureActiveTripForOrder } from '../trips/policy.ts';
import { loadDeclaredFactCatalog } from '../scan/context.ts';
import { lookupOwnerBarcode, requireScannableOwnerBarcode } from '../scan/catalog-gate.ts';
import { pendingReviewMap } from '../scan/review.ts';
import { resolveSubjectReviewMarks } from '../scan/review-actions.ts';
import {
  itemRowSchema,
  itemSql,
  lineNoOf,
  loadLines,
  loadOrder,
  loadSession,
  readWorkList,
  sessionRowSchema,
  type workLineRowSchema,
  type workOrderRowSchema,
} from './store.ts';
import { readWorkListContext } from './confirmed.ts';

type Line = z.infer<typeof workLineRowSchema>;
type Order = z.infer<typeof workOrderRowSchema>;
type Session = z.infer<typeof sessionRowSchema>;
type Channel = 'web' | 'pda' | 'miniapp';
interface Context {
  orderId: string;
  order: Order;
  lines: Line[];
  actor: Actor;
  channel: Channel;
}

/**
 * P13-WX R3（§9.3）：原趟 guard（成对提供）。
 * 两端都未提供 = 旧调用兼容（不校验，保持原活动趟/会话规则）；
 * 两端都提供 = 写事务内要求当前活动趟 id 与车号均与 expected 一致，否则 409 WORK_TRIP_CHANGED 且不写任何作业项。
 * P13-WX R4（§10.1）：guard 在 replayCommand 之后执行；原请求已执行（同键同正文）时直接重放原结果，
 * 不再用当前趟覆盖原结果；只有已按原 key 查过且无既有命令记录时，WORK_TRIP_CHANGED 才带
 * data.idempotencyChecked:true 作为“服务端明确拒绝且原请求未执行”的凭据。
 */
export interface WorkTripGuard {
  expectedTripId?: string;
  expectedTripVehicleNo?: string;
}

/**
 * “已在同一写事务内按原 actor+scope+idempotencyKey 查过 idempotent_commands 且无既有记录”的证明。
 * 只能由 replayOrProve() 在 replayCommand 未命中后产生；assertWorkTripGuard 要求显式传入，
 * 避免未来调用点在未完成 replay/lookup 前误返回 idempotencyChecked:true。
 */
export interface WorkTripGuardProof {
  readonly idempotencyChecked: true;
}

/**
 * replay-first（§10.1）：同键同正文命中返回原结果；同键不同正文由 replayCommand 抛 IDEMPOTENCY_CONFLICT
 * （不得被 guard 覆盖）；仅未命中时返回证明，供随后的原趟 guard 在拒绝时附带未执行证据。
 */
async function replayOrProve<T>(
  db: Database,
  scope: string,
  key: string,
  payload: unknown,
  actor: Actor,
  schema: z.ZodType<T>,
): Promise<{ hit: true; result: T } | { hit: false; proof: WorkTripGuardProof }> {
  const previous = await replayCommand(db, scope, key, payload, actor, schema);
  if (previous !== undefined) return { hit: true, result: previous };
  return { hit: false, proof: { idempotencyChecked: true } };
}

export async function assertWorkTripGuard(
  db: Database,
  orderId: string,
  guard: WorkTripGuard,
  sessionId: string | null,
  proof: WorkTripGuardProof,
): Promise<void> {
  if (guard.expectedTripId === undefined || guard.expectedTripVehicleNo === undefined) return;
  const active = (await p51Ready(db)) ? await activeTrip(db, orderId) : null;
  if (active && active.id === guard.expectedTripId && active.vehicleNo === guard.expectedTripVehicleNo) return;
  const context = await readWorkListContext(db, orderId);
  throw new AppError('WORK_TRIP_CHANGED', workListCopy.tripChanged, 409, {
    expectedTripId: guard.expectedTripId,
    expectedTripVehicleNo: guard.expectedTripVehicleNo,
    activeTrip: context.activeTrip,
    latestSession: context.latestSession,
    sessionId,
    idempotencyChecked: proof.idempotencyChecked,
  });
}

/**
 * 可写单据守卫：与既有清点/确认口径一致，只允许未发货、非历史来源的 open 单。
 * 作业清单不写库存/流水，也不改确认口径；发货后清单只读，进入实发更正/撤销流程。
 */
export async function writableWorkOrder(db: Database, orderId: string): Promise<Order> {
  await lockPlan(db, orderId);
  const order = await loadOrder(db, orderId);
  const shipped = await db.get('SELECT id FROM outbound_shipments WHERE order_id=? LIMIT 1', [orderId]);
  const p51 = await p51Ready(db);
  const writableStatus = p51 ? ['open', 'partially_shipped'].includes(order.status) : order.status === 'open';
  if (!writableStatus || order.sourceId != null || (!p51 && shipped))
    throw new AppError('PLAN_CLOSED', workListCopy.lineClosed, 409);
  return order;
}

/** 作业会话必须属于当前活动趟；迁移前遗留的空 trip 会话在下一次写入时绑定。 */
async function bindSessionTrip(
  db: Database,
  orderId: string,
  session: Session,
  actor: Actor,
): Promise<Session> {
  if (!(await p51Ready(db))) return session;
  const active = await ensureActiveTripForOrder(db, orderId, actor);
  if (session.tripId == null) {
    await db.run('UPDATE outbound_work_sessions SET trip_id=? WHERE id=?', [active.id, session.id]);
    return { ...session, tripId: active.id, tripNo: active.tripNo };
  }
  if (session.tripId !== active.id)
    throw new AppError('TRIP_NOT_OPEN', '该作业次属于已结束趟次，请开始新一趟后再登记', 409, {
      tripId: session.tripId,
      activeTripId: active.id,
    });
  return session;
}

async function lockSession(db: Database, orderId: string, sessionId: string): Promise<Session> {
  const row = await db.get(
    `SELECT id,order_id AS orderId,attempt_no AS attemptNo,version,status,created_by AS createdBy,
    created_at AS createdAt,closed_by AS closedBy,closed_at AS closedAt,updated_at AS updatedAt
    FROM outbound_work_sessions WHERE id=? AND order_id=? FOR UPDATE`,
    [sessionId, orderId],
  );
  if (!row) throw new AppError('NOT_FOUND', '作业清单不存在', 404);
  const session = sessionRowSchema.parse(row);
  if (session.status !== 'open') throw new AppError('PLAN_CLOSED', workListCopy.sessionClosed, 409);
  return session;
}

async function insertEvent(
  db: Database,
  input: {
    sessionId: string;
    orderId: string;
    action: 'session.created' | 'session.closed' | 'item.added' | 'item.revoked' | 'item.replaced' | 'list.saved';
    itemId: string | null;
    actor: Actor;
    channel: Channel;
    detail: Record<string, unknown> | null;
  },
): Promise<void> {
  await db.run(
    `INSERT INTO outbound_work_events(id,session_id,order_id,item_id,action,actor,channel,detail_json,created_at)
    VALUES(?,?,?,?,?,?,?,?,?)`,
    [
      randomUUID(),
      input.sessionId,
      input.orderId,
      input.itemId,
      input.action,
      input.actor.username,
      input.channel,
      input.detail ? JSON.stringify(input.detail) : null,
      sqlDate(new Date().toISOString()),
    ],
  );
}

function snapshot(order: Order, line: Line) {
  return {
    lineNo: lineNoOf(line),
    ownerCode: order.ownerCode,
    ownerName: order.ownerName,
    productCode: line.productCode,
    productName: line.productName,
    productModel: line.productModel,
  };
}

interface ResolvedWeight {
  barcode: string | null;
  unitWeightGrams: number;
  weightSource: 'catalog' | 'line' | 'manual';
  catalogVersion: number | null;
  catalogWeightGrams: number | null;
  /** 原始扫码 UUID 指向的既有事实已撤销：不得生成有效作业项。 */
  factRevoked: boolean;
  /**
   * P13-WX D3：实际库存桶来源（仅 entryMethod='select' 且无条码）。
   * 扫码/手输没有可靠批号/等级来源 → null，不得复制计划行批次/等级冒充实物信息。
   */
  actual: { batchId: string | null; batchNo: string | null; grade: string | null } | null;
}

/** D3 实际件重桶：在写事务内按当前订单仓库/货主/商品 + 计划行限制重验正库存实桶。 */
async function resolveActualBucket(
  db: Database,
  ctx: Context,
  line: Line,
  input: WorkListItemInput,
): Promise<{ batchId: string | null; batchNo: string | null; grade: string | null; pieceWeightGrams: number }> {
  const bucket = input.bucket;
  if (!bucket) throw new AppError('BUCKET_NOT_ALLOWED', workListCopy.bucketRequiredForSelect, 422);
  if (line.measureMode !== 'piece_weight')
    throw new AppError('BUCKET_NOT_ALLOWED', '按包数和吨数登记的行不能选择按件重登记的库存', 422);
  const batchId = bucket.batchId ?? null;
  const grade = normalizeLineGrade(bucket.grade);
  if (batchId === null && grade !== null)
    throw new AppError('BUCKET_NOT_ALLOWED', workListCopy.bucketGradeRequiresBatch, 422);
  const planGrade = normalizeLineGrade(line.grade);
  // D3：计划明确指定的维度必须精确相等；未指定（null/空）的维度通配，不按 null-only 过滤。
  if ((line.batchId != null && batchId !== line.batchId) || (planGrade != null && grade !== planGrade))
    throw new AppError('BUCKET_NOT_ALLOWED', '所选按件重登记的库存，其批次/等级不符合该行计划限制', 422, {
      lineNo: lineNoOf(line),
    });
  const row = await db.get(
    `SELECT b.batch_id AS batchId,b.grade AS grade,b.piece_weight_grams AS pieceWeightGrams,
      pb.batch_no AS batchNo
    FROM stock_buckets b
    LEFT JOIN product_batches pb ON pb.id=b.batch_id
    WHERE b.warehouse_code=? AND b.owner_code=? AND b.product_id=? AND b.is_shadow=0 AND b.pieces>0
      AND b.batch_key=IFNULL(?,'') AND b.grade_key=IFNULL(?,'') AND b.piece_weight_grams=?
    LIMIT 1`,
    [ctx.order.warehouseCode, ctx.order.ownerCode, line.productId, batchId ?? '', grade ?? '', bucket.pieceWeightGrams],
  );
  if (!row)
    throw new AppError(
      'BUCKET_NOT_ALLOWED',
      '所选按件重登记的库存，在当前订单仓库/货主/商品下已无可用库存，请刷新候选后重试',
      422,
      { lineNo: lineNoOf(line) },
    );
  const actualBatchId = row.batchId == null ? null : String(row.batchId);
  const actualGrade = normalizeLineGrade(row.grade == null ? null : String(row.grade));
  if (actualBatchId !== batchId || actualGrade !== grade || Number(row.pieceWeightGrams) !== bucket.pieceWeightGrams)
    throw new AppError('BUCKET_NOT_ALLOWED', '所选按件重登记的库存与当前库存不一致，请刷新候选后重试', 422);
  return {
    batchId: actualBatchId,
    batchNo: row.batchNo == null ? null : String(row.batchNo),
    grade: actualGrade,
    pieceWeightGrams: Number(row.pieceWeightGrams),
  };
}

async function resolveWeight(db: Database, ctx: Context, input: WorkListItemInput, line: Line): Promise<ResolvedWeight> {
  if (input.scanFactId) {
    const fact = await db.get(
      `SELECT f.id,f.plan_id AS planId,f.barcode,f.weight_tonnes AS weightTonnes,f.catalog_version AS catalogVersion,
      f.revoked_at AS revokedAt FROM scan_facts f WHERE f.id=?`,
      [input.scanFactId],
    );
    if (fact) {
      if (String(fact.planId) !== ctx.orderId)
        throw new AppError('FACT_ORDER_MISMATCH', workListCopy.factOrderMismatch, 422);
      if (input.barcode != null && input.barcode !== String(fact.barcode))
        throw new AppError('FACT_MISMATCH', workListCopy.factMismatch, 422);
      // P24：待核对的扫码事实不得挂成有效作业项；旧行不自动继承到新行/其他行。
      const pending = await pendingReviewMap(db, 'scan_fact', [input.scanFactId]);
      if (pending.has(input.scanFactId))
        throw new AppError('CATALOG_REVIEW_REQUIRED', '扫码记录处于待核对状态，不能挂为有效作业项', 409, {
          scanFactId: input.scanFactId,
          reasons: pending.get(input.scanFactId)!.reasons,
        });
      const declared = await loadDeclaredFactCatalog(db, {
        id: String(fact.id),
        barcode: String(fact.barcode),
        weightGrams: decimalToGrams(fact.weightTonnes),
        catalogVersion: Number(fact.catalogVersion),
        weightSource: 'catalog',
        deviceId: 'work-list',
        scannedAt: new Date().toISOString(),
        planVersion: 1,
      });
      if (declared.productOwnerCode != null && declared.productOwnerCode !== ctx.order.ownerCode)
        throw new AppError('OWNER_MISMATCH', '扫码记录属于其他货主，不能挂到本单作业项', 422, {
          barcodeOwnerCode: declared.productOwnerCode,
          orderOwnerCode: ctx.order.ownerCode,
        });
      const ownerAware = ctx.order.ownerCode && (await p53CatalogReady(db));
      let lineProductCode = declared.productCode;
      let lineProductName = declared.productName ?? declared.productCode;
      if (ownerAware) {
        const lookup = await lookupOwnerBarcode(db, ctx.order.ownerCode, String(fact.barcode));
        if (lookup.versionId != null) {
          const current = await requireScannableOwnerBarcode(db, ctx.order.ownerCode, String(fact.barcode));
          if (declared.productCode != null && declared.productCode !== current.product!.code)
            throw new AppError(
              'CATALOG_CORRECTION_REQUIRED',
              '目录商品已纠正，旧扫码记录须保留原解释并待核对，不能自动挂到新商品行',
              409,
              { scanFactId: input.scanFactId },
            );
          lineProductCode = current.product!.code;
          lineProductName = current.product!.name;
        }
      }
      if (lineProductCode == null)
        throw new AppError('CATALOG_SCAN_UNMAPPED', '扫码记录对应的条码未映射系统商品，不能挂为有效作业项', 422, {
          scanFactId: input.scanFactId,
        });
      if (lineProductCode !== line.productCode)
        throw new AppError(
          'LINE_PRODUCT_MISMATCH',
          `扫码记录属于商品：${String(lineProductName)}，不能挂到第 ${lineNoOf(line)} 行`,
          422,
          {
            lineNo: lineNoOf(line),
            barcodeProduct: { code: String(lineProductCode), name: String(lineProductName) },
          },
        );
      // 旧行不自动继承到新行/其他行：扫码事实原行与所选行必须一致。
      const factContext = await db.get('SELECT outbound_line_id AS lineId FROM scan_fact_context WHERE fact_id=?', [
        input.scanFactId,
      ]);
      if (factContext?.lineId != null && String(factContext.lineId) !== line.id)
        throw new AppError(
          'FACT_LINE_MISMATCH',
          `扫码记录属于原计划行，不能自动关联到第 ${lineNoOf(line)} 行`,
          422,
          { lineNo: lineNoOf(line), scanFactId: input.scanFactId },
        );
      const weightGrams = decimalToGrams(fact.weightTonnes);
      return {
        barcode: String(fact.barcode),
        unitWeightGrams: weightGrams,
        weightSource: 'catalog',
        catalogVersion: Number(fact.catalogVersion),
        catalogWeightGrams: weightGrams,
        factRevoked: fact.revokedAt != null,
        actual: null,
      };
    }
  }
  if (input.barcode != null) {
    const catalog = await barcodeEntry(db, input.barcode, line.productCode, {
      lineNo: lineNoOf(line),
      orderOwnerCode: ctx.order.ownerCode,
    });
    return {
      barcode: input.barcode,
      unitWeightGrams: catalog.weightGrams,
      weightSource: 'catalog',
      catalogVersion: catalog.versionId,
      catalogWeightGrams: catalog.weightGrams,
      factRevoked: false,
      // P13WX-10：目录/条码无批号等级来源，不得复制计划行值当实物信息。
      actual: null,
    };
  }
  if (input.entryMethod === 'select') {
    if (line.measureMode !== 'piece_weight')
      throw new AppError('BUCKET_NOT_ALLOWED', '这行按包数和吨数登记，请清除已选的件重。', 422);
    const actual = await resolveActualBucket(db, ctx, line, input);
    return {
      barcode: null,
      unitWeightGrams: actual.pieceWeightGrams,
      weightSource: input.weightSource === 'line' ? 'line' : 'manual',
      catalogVersion: null,
      catalogWeightGrams: null,
      factRevoked: false,
      actual: { batchId: actual.batchId, batchNo: actual.batchNo, grade: actual.grade },
    };
  }
  return {
    barcode: null,
    unitWeightGrams: input.unitWeightGrams!,
    weightSource: input.weightSource === 'line' ? 'line' : 'manual',
    catalogVersion: null,
    catalogWeightGrams: null,
    factRevoked: false,
    actual: null,
  };
}

async function activeCount(db: Database, sessionId: string): Promise<number> {
  return Number(
    (await db.get("SELECT COUNT(*) AS n FROM outbound_work_items WHERE session_id=? AND status='active'", [sessionId]))
      ?.n ?? 0,
  );
}

type StoredItem = z.infer<typeof itemRowSchema>;

/**
 * P13WX-10：同一 clientKey 必须是同一动作、同一正文；正文不同必须冲突拒绝，绝不返回旧项当成功。
 * 比较的是业务正文（行/条码/录入方式/件数/实际桶来源/扫码事实），不比较服务端解析出的目录重量。
 */
function sameClientKeyBody(input: WorkListItemInput, item: StoredItem): boolean {
  if (input.lineId !== item.lineId) return false;
  if (input.entryMethod !== item.entryMethod) return false;
  if (input.pieceCount !== item.pieceCount) return false;
  const inputScanFactId = input.scanFactId ?? null;
  if (inputScanFactId !== item.scanFactId) return false;
  const barcodeMatches =
    (input.barcode ?? null) === item.barcode ||
    // 旧 PDA 事实路径可省略 barcode（服务端按 fact.barcode 落库）。
    (input.barcode == null && inputScanFactId != null && item.scanFactId === inputScanFactId);
  if (!barcodeMatches) return false;
  if (item.barcode != null) {
    // 手输/扫码的件重由目录解析，客户端 unitWeightGrams 必须为空（schema 已限）；不比较解析值。
    if (input.unitWeightGrams != null) return false;
    const expectedSource = input.weightSource ?? 'catalog';
    if (expectedSource !== item.weightSource) return false;
    // F-07：条码/手输没有实物批次来源，客户端也不能提供 batch/grade；历史项可能带旧版复制的
    // 计划行 batchId/batchNo/grade，不得拿服务端历史快照误判为“正文不同”。
    return input.bucket == null;
  }
  if (input.unitWeightGrams == null || input.unitWeightGrams !== item.unitWeightGrams) return false;
  const expectedSource = input.weightSource === 'line' ? 'line' : 'manual';
  if (expectedSource !== item.weightSource) return false;
  if (input.entryMethod === 'select') {
    const bucket = input.bucket;
    if (!bucket) return false;
    return (
      item.batchId === (bucket.batchId ?? null) &&
      normalizeLineGrade(item.grade) === normalizeLineGrade(bucket.grade) &&
      item.unitWeightGrams === bucket.pieceWeightGrams
    );
  }
  // 同理：无条码手输的 batch/grade 客户端不可提供，历史快照不参与正文比较。
  return input.bucket == null;
}

/** 重传/重试识别：同 clientKey 或同原始扫码 UUID 的项视作同一条记录，不复活、不重复。
 * 扫码 UUID 与条码在**整张出库单**范围内识别，避免分次作业重复登记同一件实物。 */
async function existingItem(
  db: Database,
  orderId: string,
  sessionId: string,
  input: WorkListItemInput,
): Promise<
  | { item: StoredItem; otherAttempt: boolean; matchedBy: 'client_key' | 'scan_fact_id' }
  | undefined
> {
  const read = async (column: 'client_key' | 'scan_fact_id', value: string) => {
    const row = await db.get(
      `${itemSql} WHERE order_id=? AND ${column}=? ORDER BY recorded_at,id LIMIT 1`,
      [orderId, value],
    );
    if (!row) return undefined;
    return {
      item: itemRowSchema.parse(row),
      otherAttempt: String(row.sessionId) !== sessionId,
      matchedBy: column,
    };
  };
  if (input.clientKey) {
    const found = await read('client_key', input.clientKey);
    if (found) return found;
  }
  if (input.scanFactId) {
    const found = await read('scan_fact_id', input.scanFactId);
    if (found) return found;
  }
  return undefined;
}

interface ApplyResult {
  itemId: string;
  outcome: 'applied' | 'duplicate' | 'not_active';
  barcode?: string | null;
  productName?: string;
  weightGrams?: number;
}

async function insertItem(
  db: Database,
  ctx: Context,
  sessionId: string,
  input: WorkListItemInput,
  line: Line,
  weight: ResolvedWeight,
  replacesItemId: string | null,
): Promise<string> {
  const id = randomUUID();
  const now = sqlDate(new Date().toISOString());
  const row = snapshot(ctx.order, line);
  await db.run(
    `INSERT INTO outbound_work_items(id,session_id,order_id,line_id,line_no,owner_code,owner_name,
    product_code,product_name,product_model,batch_id,batch_no,grade,barcode,unit_weight_grams,piece_count,
    weight_source,catalog_version,catalog_weight_grams,scan_fact_id,source,entry_method,status,sync_status,
    replaces_item_id,replaced_by_item_id,client_key,revoke_reason,recorded_by,recorded_at,ended_by,ended_at)
    VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    [
      id,
      sessionId,
      ctx.orderId,
      line.id,
      row.lineNo,
      row.ownerCode,
      row.ownerName,
      row.productCode,
      row.productName,
      row.productModel,
      weight.actual?.batchId ?? null,
      weight.actual?.batchNo ?? null,
      weight.actual?.grade ?? null,
      weight.barcode,
      weight.unitWeightGrams,
      input.pieceCount,
      weight.weightSource,
      weight.catalogVersion,
      weight.catalogWeightGrams,
      input.scanFactId,
      ctx.channel,
      input.entryMethod,
      'active',
      'uploaded',
      replacesItemId,
      null,
      input.clientKey,
      null,
      ctx.actor.username,
      now,
      null,
      null,
    ],
  );
  return id;
}

async function applyAdd(
  db: Database,
  ctx: Context,
  sessionId: string,
  input: WorkListItemInput,
  replacesItemId: string | null = null,
): Promise<ApplyResult> {
  const existing = await existingItem(db, ctx.orderId, sessionId, input);
  if (existing) {
    // P13WX-10：同 clientKey 不同正文 → 409 冲突拒绝（不得返回旧项当成功）；同 key 同正文保持幂等。
    if (existing.matchedBy === 'client_key' && !sameClientKeyBody(input, existing.item))
      throw new AppError('CLIENT_KEY_CONFLICT', workListCopy.clientKeyConflict, 409, {
        clientKey: input.clientKey,
        originalItemId: existing.item.id,
      });
    if (existing.otherAttempt) {
      if (existing.item.status === 'active' && input.scanFactId)
        throw new AppError('PACKAGE_ALREADY_COUNTED', workListCopy.duplicateInOtherAttempt, 422, {
          scanFactId: input.scanFactId,
        });
      return {
        itemId: existing.item.id,
        outcome: existing.item.status === 'active' ? 'duplicate' : 'not_active',
      };
    }
    return {
      itemId: existing.item.id,
      outcome: existing.item.status === 'active' ? 'duplicate' : 'not_active',
    };
  }
  const line = ctx.lines.find((item) => item.id === input.lineId);
  if (!line) throw new AppError('LINE_NOT_IN_ORDER', workListCopy.lineNotInOrder, 422);
  if (await p51Ready(db)) {
    const closure = await db.get('SELECT id FROM outbound_line_closures WHERE line_id=?', [line.id]);
    if (closure) throw new AppError('LINE_ALREADY_CLOSED', '该行已结束待发，不能继续登记装车', 409);
  }
  if ((await activeCount(db, sessionId)) >= WORK_LIST_LIMITS.maxActiveItems)
    throw new AppError('WORK_LIST_FULL', workListCopy.listFull, 422);
  const weight = await resolveWeight(db, ctx, input, line);
  if (weight.factRevoked) return { itemId: '', outcome: 'not_active' };
  if (weight.barcode != null) {
    await assertBarcodeOwnedElsewhere(db, ctx.orderId, ctx.order.ownerCode, weight.barcode);
    const duplicate = await db.get(
      `SELECT id,line_no AS lineNo,session_id AS sessionId FROM outbound_work_items
      WHERE order_id=? AND barcode=? AND status='active' FOR UPDATE`,
      [ctx.orderId, weight.barcode],
    );
    if (duplicate) {
      const otherAttempt = String(duplicate.sessionId) !== sessionId;
      throw new AppError(
        'PACKAGE_ALREADY_COUNTED',
        `${otherAttempt ? workListCopy.duplicateInOtherAttempt : workListCopy.duplicateBarcode}（第 ${Number(duplicate.lineNo)} 行）`,
        422,
        { barcode: weight.barcode, originalLineNo: Number(duplicate.lineNo) },
      );
    }
  }
  const itemId = await insertItem(db, ctx, sessionId, input, line, weight, replacesItemId);
  await insertEvent(db, {
    sessionId,
    orderId: ctx.orderId,
    action: 'item.added',
    itemId,
    actor: ctx.actor,
    channel: ctx.channel,
    detail: {
      barcode: weight.barcode,
      lineNo: lineNoOf(line),
      pieceCount: input.pieceCount,
      weightGrams: weight.unitWeightGrams * input.pieceCount,
      source: ctx.channel,
      entryMethod: input.entryMethod,
      scanFactId: input.scanFactId,
      replacesItemId,
      batchId: weight.actual?.batchId ?? null,
      batchNo: weight.actual?.batchNo ?? null,
      grade: weight.actual?.grade ?? null,
      pieceWeightGrams: weight.actual ? weight.unitWeightGrams : null,
    },
  });
  return {
    itemId,
    outcome: 'applied',
    barcode: weight.barcode,
    productName: line.productName,
    weightGrams: weight.unitWeightGrams * input.pieceCount,
  };
}

async function revokeFact(db: Database, orderId: string, scanFactId: string | null, actor: Actor): Promise<void> {
  if (!scanFactId) return;
  // 复用既有 scan_facts 撤回人/时间：保留第一次撤回的操作人，重传不会改写撤回痕迹。
  await db.run(
    'UPDATE scan_facts SET revoked_at=COALESCE(revoked_at,UTC_TIMESTAMP(3)),revoked_by=COALESCE(revoked_by,?) WHERE id=?',
    [actor.username, scanFactId],
  );
  // P24：原扫码事实撤回失效后自动关闭其待核对标记。
  await resolveSubjectReviewMarks(db, {
    subjectKind: 'scan_fact',
    subjectId: scanFactId,
    orderId,
    actor,
    note: '扫码记录已撤回',
  });
}

async function applyRemove(
  db: Database,
  ctx: Context,
  sessionId: string,
  itemId: string,
  reason: string | null,
): Promise<ApplyResult> {
  const item = await itemRow(db, sessionId, itemId);
  if (item.status === 'revoked') return { itemId, outcome: 'duplicate' };
  if (item.status === 'replaced') throw new AppError('ITEM_NOT_ACTIVE', workListCopy.itemNotActive, 409);
  const now = sqlDate(new Date().toISOString());
  await db.run(
    `UPDATE outbound_work_items SET status='revoked',revoke_reason=?,ended_by=?,ended_at=? WHERE id=?`,
    [reason, ctx.actor.username, now, itemId],
  );
  await revokeFact(db, ctx.orderId, item.scanFactId, ctx.actor);
  // P24：作业项撤回后自动关闭其待核对标记（保留原项与撤回痕迹）。
  await resolveSubjectReviewMarks(db, {
    subjectKind: 'job_item',
    subjectId: itemId,
    orderId: ctx.orderId,
    actor: ctx.actor,
    note: '作业项已撤回',
  });
  await insertEvent(db, {
    sessionId,
    orderId: ctx.orderId,
    action: 'item.revoked',
    itemId,
    actor: ctx.actor,
    channel: ctx.channel,
    detail: { barcode: item.barcode, reason, lineNo: item.lineNo },
  });
  return {
    itemId,
    outcome: 'applied',
    barcode: item.barcode,
    productName: item.productName,
    weightGrams: item.weightGrams,
  };
}

async function itemRow(db: Database, sessionId: string, itemId: string) {
  const row = await db.get(
    `SELECT id,session_id AS sessionId,order_id AS orderId,line_id AS lineId,line_no AS lineNo,
    owner_code AS ownerCode,owner_name AS ownerName,product_code AS productCode,product_name AS productName,
    product_model AS productModel,batch_id AS batchId,batch_no AS batchNo,NULLIF(grade,'') AS grade,barcode,
    unit_weight_grams AS unitWeightGrams,piece_count AS pieceCount,unit_weight_grams*piece_count AS weightGrams,
    weight_source AS weightSource,catalog_version AS catalogVersion,catalog_weight_grams AS catalogWeightGrams,
    scan_fact_id AS scanFactId,source,entry_method AS entryMethod,status,sync_status AS syncStatus,
    replaces_item_id AS replacesItemId,replaced_by_item_id AS replacedByItemId,client_key AS clientKey,
    revoke_reason AS revokeReason,recorded_by AS recordedBy,recorded_at AS recordedAt,
    ended_by AS endedBy,ended_at AS endedAt FROM outbound_work_items WHERE id=? AND session_id=?`,
    [itemId, sessionId],
  );
  if (!row) throw new AppError('NOT_FOUND', '作业项不存在', 404);
  return itemRowSchema.parse(row);
}

async function applyReplace(
  db: Database,
  ctx: Context,
  sessionId: string,
  itemId: string,
  reason: string | null,
  input: WorkListItemInput,
): Promise<ApplyResult> {
  const old = await itemRow(db, sessionId, itemId);
  if (old.status === 'replaced') return { itemId: old.replacedByItemId ?? itemId, outcome: 'duplicate' };
  if (old.status === 'revoked') throw new AppError('ITEM_NOT_ACTIVE', workListCopy.itemNotActive, 409);
  if (input.scanFactId != null && input.scanFactId === old.scanFactId)
    throw new AppError('WORK_ITEM_UNCHANGED', workListCopy.replaceNeedsDifferentItem, 422);
  if (input.barcode != null && old.barcode != null && input.barcode === old.barcode)
    throw new AppError('WORK_ITEM_UNCHANGED', workListCopy.replaceNeedsDifferentItem, 422);
  const added = await applyAdd(db, ctx, sessionId, input, old.id);
  if (added.outcome !== 'applied')
    throw new AppError('ITEM_NOT_ACTIVE', workListCopy.itemNotActive, 409);
  const now = sqlDate(new Date().toISOString());
  await db.run(
    `UPDATE outbound_work_items SET status='replaced',replaced_by_item_id=?,revoke_reason=?,ended_by=?,ended_at=?
    WHERE id=?`,
    [added.itemId, reason, ctx.actor.username, now, old.id],
  );
  await revokeFact(db, ctx.orderId, old.scanFactId, ctx.actor);
  // P24：被替换作业项自动关闭待核对标记（原项与替换关系保留）。
  await resolveSubjectReviewMarks(db, {
    subjectKind: 'job_item',
    subjectId: old.id,
    orderId: ctx.orderId,
    actor: ctx.actor,
    note: '作业项已替换',
  });
  await insertEvent(db, {
    sessionId,
    orderId: ctx.orderId,
    action: 'item.replaced',
    itemId: old.id,
    actor: ctx.actor,
    channel: ctx.channel,
    detail: { barcode: old.barcode, replacedByItemId: added.itemId, reason, lineNo: old.lineNo },
  });
  return {
    itemId: added.itemId,
    outcome: 'applied',
    barcode: added.barcode ?? null,
    productName: added.productName,
    weightGrams: added.weightGrams ?? 0,
  };
}

async function applyOperation(
  db: Database,
  ctx: Context,
  sessionId: string,
  operation: WorkListOperation,
): Promise<ApplyResult> {
  if (operation.type === 'add') return applyAdd(db, ctx, sessionId, operation.item);
  if (operation.type === 'remove') return applyRemove(db, ctx, sessionId, operation.itemId, operation.reason);
  return applyReplace(db, ctx, sessionId, operation.itemId, operation.reason, operation.item);
}

async function bumpVersion(db: Database, sessionId: string): Promise<void> {
  await db.run('UPDATE outbound_work_sessions SET version=version+1,updated_at=? WHERE id=?', [
    sqlDate(new Date().toISOString()),
    sessionId,
  ]);
}

async function writeAudit(
  db: Database,
  ctx: Context,
  action: string,
  before: Record<string, unknown>,
  after: Record<string, unknown>,
): Promise<void> {
  await audit(db, ctx.actor, { action, targetId: ctx.orderId, before, after: { orderNo: ctx.order.orderNo, ...after } });
}

/**
 * 新建/继续作业次。同一出库单默认复用当前 open 作业次（重开页面不丢清单）；
 * newAttempt=true 关闭当前次并开下一作业次（一次出库计划可分次作业）。
 */
export async function createWorkSession(
  db: Database,
  orderId: string,
  rawInput: unknown,
  key: string,
  actor: Actor,
) {
  const input = workListSessionInputSchema.parse(rawInput ?? {});
  return db.transaction(async (tx) => {
    await lockPlan(tx, orderId);
    const payload = { orderId, ...input };
    const replay = await replayOrProve(tx, 'work-list.session', key, payload, actor, workListWriteResultSchema);
    if (replay.hit) return replay.result;
    await assertWorkTripGuard(tx, orderId, input, null, replay.proof);
    const order = await writableWorkOrder(tx, orderId);
    const p51 = await p51Ready(tx);
    const activeTrip = p51 ? await ensureActiveTripForOrder(tx, orderId, actor) : null;
    const current = await loadSession(tx, orderId);
    const channel = (actor.channel ?? 'web') as Channel;
    const now = sqlDate(new Date().toISOString());
    let sessionId: string;
    const currentMatchesTrip = !p51 || current?.tripId == null || current.tripId === activeTrip?.id;
    if (current?.status === 'open' && !input.newAttempt && currentMatchesTrip) sessionId = current.id;
    else {
      if (current?.status === 'open') {
        await tx.run(`UPDATE outbound_work_sessions SET status='closed',closed_by=?,closed_at=?,updated_at=? WHERE id=?`, [
          actor.username,
          now,
          now,
          current.id,
        ]);
        await insertEvent(tx, {
          sessionId: current.id,
          orderId,
          action: 'session.closed',
          itemId: null,
          actor,
          channel,
          detail: { attemptNo: current.attemptNo },
        });
      }
      sessionId = randomUUID();
      const attemptNo = Number(current?.attemptNo ?? 0) + 1;
      if (activeTrip)
        await tx.run(
          `INSERT INTO outbound_work_sessions(id,order_id,trip_id,attempt_no,version,status,created_by,created_at,updated_at)
          VALUES(?,?,?,?,?,?,?,?,?)`,
          [sessionId, orderId, activeTrip.id, attemptNo, 0, 'open', actor.username, now, now],
        );
      else
        await tx.run(
          `INSERT INTO outbound_work_sessions(id,order_id,attempt_no,version,status,created_by,created_at,updated_at)
          VALUES(?,?,?,?,?,?,?,?)`,
          [sessionId, orderId, attemptNo, 0, 'open', actor.username, now, now],
        );
      await insertEvent(tx, {
        sessionId,
        orderId,
        action: 'session.created',
        itemId: null,
        actor,
        channel,
        detail: { attemptNo, tripId: activeTrip?.id ?? null, tripNo: activeTrip?.tripNo ?? null },
      });
      await writeAudit(
        tx,
        { orderId, order, lines: [], actor, channel },
        'work-list.create',
        {},
        { version: 0, attemptNo, tripId: activeTrip?.id ?? null, tripNo: activeTrip?.tripNo ?? null },
      );
    }
    const result = { outcome: 'applied' as const, list: await readWorkList(tx, orderId, sessionId) };
    await saveCommand(tx, 'work-list.session', key, payload, actor, result);
    return workListWriteResultSchema.parse(result);
  });
}

export async function addWorkItem(
  db: Database,
  orderId: string,
  sessionId: string,
  input: WorkListItemInput,
  key: string,
  actor: Actor,
  guard: WorkTripGuard = {},
) {
  return db.transaction(async (tx) => {
    await lockPlan(tx, orderId);
    const payload = { orderId, sessionId, item: input, ...guard };
    const replay = await replayOrProve(
      tx,
      'work-list.add',
      key,
      payload,
      actor,
      workListWriteResultSchema,
    );
    if (replay.hit) return replay.result;
    await assertWorkTripGuard(tx, orderId, guard, sessionId, replay.proof);
    const order = await writableWorkOrder(tx, orderId);
    await bindSessionTrip(tx, orderId, await lockSession(tx, orderId, sessionId), actor);
    const ctx: Context = { orderId, order, lines: await loadLines(tx, orderId), actor, channel: actor.channel ?? 'web' };
    const applied = await applyAdd(tx, ctx, sessionId, input);
    if (applied.outcome === 'applied') {
      await bumpVersion(tx, sessionId);
      await writeAudit(tx, ctx, 'work-list.add', {}, {
        barcode: applied.barcode ?? null,
        productName: applied.productName ?? null,
        packages: input.pieceCount,
        weightGrams: applied.weightGrams ?? 0,
      });
    }
    const result = {
      outcome: applied.outcome,
      list: await readWorkList(tx, orderId, sessionId),
    };
    await saveCommand(tx, 'work-list.add', key, payload, actor, result);
    return workListWriteResultSchema.parse(result);
  });
}

export async function removeWorkItem(
  db: Database,
  orderId: string,
  sessionId: string,
  itemId: string,
  reason: string | null,
  key: string,
  actor: Actor,
  guard: WorkTripGuard = {},
) {
  return db.transaction(async (tx) => {
    await lockPlan(tx, orderId);
    const payload = { orderId, sessionId, itemId, reason, ...guard };
    const replay = await replayOrProve(
      tx,
      'work-list.remove',
      key,
      payload,
      actor,
      workListWriteResultSchema,
    );
    if (replay.hit) return replay.result;
    await assertWorkTripGuard(tx, orderId, guard, sessionId, replay.proof);
    const order = await writableWorkOrder(tx, orderId);
    await bindSessionTrip(tx, orderId, await lockSession(tx, orderId, sessionId), actor);
    const ctx: Context = { orderId, order, lines: await loadLines(tx, orderId), actor, channel: actor.channel ?? 'web' };
    const applied = await applyRemove(tx, ctx, sessionId, itemId, reason);
    if (applied.outcome === 'applied') {
      await bumpVersion(tx, sessionId);
      await writeAudit(tx, ctx, 'work-list.remove', {}, {
        barcode: applied.barcode ?? null,
        productName: applied.productName ?? null,
        reason,
      });
    }
    const result = { outcome: applied.outcome, list: await readWorkList(tx, orderId, sessionId) };
    await saveCommand(tx, 'work-list.remove', key, payload, actor, result);
    return workListWriteResultSchema.parse(result);
  });
}

export async function replaceWorkItem(
  db: Database,
  orderId: string,
  sessionId: string,
  itemId: string,
  reason: string | null,
  input: WorkListItemInput,
  key: string,
  actor: Actor,
  guard: WorkTripGuard = {},
) {
  return db.transaction(async (tx) => {
    await lockPlan(tx, orderId);
    const payload = { orderId, sessionId, itemId, reason, item: input, ...guard };
    const replay = await replayOrProve(
      tx,
      'work-list.replace',
      key,
      payload,
      actor,
      workListWriteResultSchema,
    );
    if (replay.hit) return replay.result;
    await assertWorkTripGuard(tx, orderId, guard, sessionId, replay.proof);
    const order = await writableWorkOrder(tx, orderId);
    await bindSessionTrip(tx, orderId, await lockSession(tx, orderId, sessionId), actor);
    const ctx: Context = { orderId, order, lines: await loadLines(tx, orderId), actor, channel: actor.channel ?? 'web' };
    const applied = await applyReplace(tx, ctx, sessionId, itemId, reason, input);
    if (applied.outcome === 'applied') {
      await bumpVersion(tx, sessionId);
      await writeAudit(tx, ctx, 'work-list.replace', {}, {
        barcode: applied.barcode ?? null,
        productName: applied.productName ?? null,
        packages: input.pieceCount,
        weightGrams: applied.weightGrams ?? 0,
        reason,
      });
    }
    const result = { outcome: applied.outcome, list: await readWorkList(tx, orderId, sessionId) };
    await saveCommand(tx, 'work-list.replace', key, payload, actor, result);
    return workListWriteResultSchema.parse(result);
  });
}

/**
 * 整单保存：版本不符 409 且不写；任一操作失败整次回滚，原清单保留；
 * 同一事务内一次换包 = 撤回/减少原项 + 加入新项，返回新版本。
 */
export async function saveWorkList(
  db: Database,
  orderId: string,
  sessionId: string,
  rawInput: unknown,
  key: string,
  actor: Actor,
) {
  const input: WorkListSaveInput = workListSaveInputSchema.parse(rawInput);
  return db.transaction(async (tx) => {
    await lockPlan(tx, orderId);
    const payload = { orderId, sessionId, ...input };
    const replay = await replayOrProve(
      tx,
      'work-list.save',
      key,
      payload,
      actor,
      workListWriteResultSchema,
    );
    if (replay.hit) return replay.result;
    await assertWorkTripGuard(tx, orderId, input, sessionId, replay.proof);
    const order = await writableWorkOrder(tx, orderId);
    const session = await lockSession(tx, orderId, sessionId);
    await bindSessionTrip(tx, orderId, session, actor);
    if (session.version !== input.version)
      throw new AppError('WORK_LIST_CONFLICT', workListCopy.conflict, 409, { version: session.version });
    const ctx: Context = { orderId, order, lines: await loadLines(tx, orderId), actor, channel: actor.channel ?? 'web' };
    const counts = { applied: 0, duplicate: 0, notActive: 0 };
    for (const operation of input.operations) {
      const applied = await applyOperation(tx, ctx, sessionId, operation);
      if (applied.outcome === 'applied') counts.applied++;
      else if (applied.outcome === 'duplicate') counts.duplicate++;
      else counts.notActive++;
    }
    if (counts.applied > 0) {
      await bumpVersion(tx, sessionId);
      await insertEvent(tx, {
        sessionId,
        orderId,
        action: 'list.saved',
        itemId: null,
        actor,
        channel: ctx.channel,
        detail: {
          version: input.version + 1,
          operations: input.operations.length,
          applied: counts.applied,
          duplicate: counts.duplicate,
          notActive: counts.notActive,
        },
      });
      await writeAudit(tx, ctx, 'work-list.save', { version: input.version }, { version: input.version + 1 });
    }
    const result = { outcome: 'applied' as const, list: await readWorkList(tx, orderId, sessionId) };
    await saveCommand(tx, 'work-list.save', key, payload, actor, result);
    return workListWriteResultSchema.parse(result);
  });
}
