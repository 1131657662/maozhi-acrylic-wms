import { randomUUID } from 'node:crypto';
import {
  planChangeInputSchema,
  planChangeResultSchema,
  type Detail,
  type PlanChangeInput,
  type PlanChangeLine,
} from '@wms/contracts';
import type { Database } from '../../db/mysql.ts';
import { gramsToDecimal } from '../../db/weight.ts';
import { sqlDate } from '../../db/dates.ts';
import { p51Ready } from '../../db/schema-support.ts';
import { checkRevision, lockPlan } from '../../shared/command.ts';
import { replayCommand, saveCommand } from '../../shared/idempotency.ts';
import { audit, type Actor } from '../../shared/audit.ts';
import { AppError, ensure } from '../../shared/errors.ts';
import { lockInventoryWriter } from '../inventory/operation.ts';
import { requireInventoryProduct } from '../inventory/posting.ts';
import { activeProduct } from '../master-data/catalogs.ts';
import { customFieldsJson, resolveCustomFieldValues } from '../custom-fields/values.ts';
import { syncCustomFieldIndex } from '../custom-fields/index-store.ts';
import { resolveNewLineMeasure } from '../document-lines/measure.ts';
import { p53CapabilityReady } from '../../db/schema-support.ts';
import { getOrder } from './repository.ts';
import { p24TablesReady } from '../scan/p24.ts';
import { markLineCancelledImpact } from '../scan/review.ts';

interface LineLoad {
  packages: number;
  weightGrams: number;
}

/** 当前活动趟在各行的有效装车量（作业项 + 已归行待归行）。 */
export async function loadedByLine(db: Database, orderId: string): Promise<Map<string, LineLoad>> {
  const result = new Map<string, LineLoad>();
  const trip = await db.get(
    "SELECT id FROM outbound_trips WHERE order_id=? AND status IN ('loading','weight_pending') LIMIT 1",
    [orderId],
  );
  if (!trip) return result;
  const tripId = String(trip.id);
  const reviewGuard = (await p24TablesReady(db)) ? 'pending' : null;
  const add = (lineId: string, packages: number, weightGrams: number) => {
    const item = result.get(lineId) ?? { packages: 0, weightGrams: 0 };
    item.packages += packages;
    item.weightGrams += weightGrams;
    result.set(lineId, item);
  };
  for (const row of await db.all(
    `SELECT wi.line_id AS lineId,COALESCE(SUM(wi.piece_count),0) AS packages,
      COALESCE(SUM(wi.unit_weight_grams*wi.piece_count),0) AS weightGrams
     FROM outbound_work_items wi
     JOIN outbound_work_sessions ws ON ws.id=wi.session_id
     WHERE ws.trip_id=? AND wi.status='active'
       ${reviewGuard ? "AND NOT EXISTS(SELECT 1 FROM catalog_entry_review_marks m WHERE m.subject_kind='job_item' AND m.subject_id=wi.id AND m.status='pending')" : ''}
     GROUP BY wi.line_id`,
    [tripId],
  ))
    add(String(row.lineId), Number(row.packages), Number(row.weightGrams));
  for (const row of await db.all(
    `SELECT assigned_line_id AS lineId,COALESCE(SUM(pieces),0) AS packages,
      COALESCE(SUM(weight_grams),0) AS weightGrams
     FROM outbound_pending_items
     WHERE trip_id=? AND status='assigned' AND assigned_line_id IS NOT NULL
       ${reviewGuard ? "AND NOT EXISTS(SELECT 1 FROM catalog_entry_review_marks m WHERE m.subject_kind='job_item' AND m.subject_id=outbound_pending_items.id AND m.status='pending')" : ''}
     GROUP BY assigned_line_id`,
    [tripId],
  ))
    add(String(row.lineId), Number(row.packages), Number(row.weightGrams));
  const drafts = new Map<string, LineLoad>();
  for (const row of await db.all(
    `SELECT line_id AS lineId,COALESCE(SUM(packages),0) AS packages,
      COALESCE(SUM(weight_grams),0) AS weightGrams
     FROM outbound_trip_lines
     WHERE trip_id=? AND disposition<>'unrecorded'
     GROUP BY line_id`,
    [tripId],
  ))
    drafts.set(String(row.lineId), {
      packages: Number(row.packages),
      weightGrams: Number(row.weightGrams),
    });
  for (const [lineId, draft] of drafts) {
    const current = result.get(lineId) ?? { packages: 0, weightGrams: 0 };
    result.set(lineId, {
      packages: Math.max(current.packages, draft.packages),
      weightGrams: Math.max(current.weightGrams, draft.weightGrams),
    });
  }
  return result;
}

/** PATCH /plan 兼容入口与计划变更共用同一数量守卫：已结束/低于已发/低于当前趟已装。 */
export async function assertPlanQuantityChanges(
  db: Database,
  order: Detail,
  changes: Array<{ lineId: string; plannedPackages: number; plannedWeightGrams: number }>,
): Promise<void> {
  const loaded = await loadedByLine(db, order.id);
  for (const change of changes) {
    const line = order.lines.find((item) => item.id === change.lineId);
    if (!line) throw new AppError('PLAN_LINES_INVALID', '变更行不属于当前出库单', 422);
    if (line.pendingClosed)
      throw new AppError('LINE_ALREADY_CLOSED', '该行已结束待发，不能再变更计划数量', 409, {
        lineId: line.id,
      });
    const effective = order.corrections?.lines.find((item) => item.originalLineId === line.id)?.effective;
    const shippedPackages = effective?.packages ?? line.actualPackages;
    const shippedWeightGrams = effective?.weightGrams ?? line.actualWeightGrams;
    if (change.plannedPackages < shippedPackages || change.plannedWeightGrams < shippedWeightGrams)
      throw new AppError('PLAN_BELOW_SHIPPED', '计划数量不能小于该行有效已发数量', 422, { lineId: line.id });
    const loading = loaded.get(line.id) ?? { packages: 0, weightGrams: 0 };
    if (change.plannedPackages < loading.packages || change.plannedWeightGrams < loading.weightGrams)
      throw new AppError('PLAN_BELOW_LOADED', '计划数量不能小于当前趟已装数量', 422, { lineId: line.id });
  }
}

async function nextChangeNo(db: Database, orderId: string): Promise<number> {
  return Number(
    (await db.get('SELECT COALESCE(MAX(change_no),0)+1 AS n FROM outbound_plan_changes WHERE order_id=?', [orderId]))
      ?.n ?? 1,
  );
}

export async function insertChangeHeader(
  db: Database,
  input: { orderId: string; id?: string; reason: string; baseRevision: number; actor: Actor },
): Promise<{ id: string; changeNo: number }> {
  const id = input.id ?? randomUUID();
  const changeNo = await nextChangeNo(db, input.orderId);
  await db.run(
    `INSERT INTO outbound_plan_changes(id,order_id,change_no,reason,base_revision,actor,created_at)
     VALUES(?,?,?,?,?,?,?)`,
    [id, input.orderId, changeNo, input.reason, input.baseRevision, input.actor.username, sqlDate(new Date().toISOString())],
  );
  return { id, changeNo };
}

export async function addChangeLine(
  db: Database,
  input: {
    changeId: string;
    operation: 'add_line' | 'increase_line' | 'decrease_line' | 'end_pending';
    lineId: string;
    productCode: string;
    beforePackages?: number | null;
    beforeWeightGrams?: number | null;
    afterPackages?: number | null;
    afterWeightGrams?: number | null;
    cancelledPackages?: number | null;
    cancelledWeightGrams?: number | null;
    reason?: string | null;
  },
): Promise<void> {
  await db.run(
    `INSERT INTO outbound_plan_change_lines(change_id,operation,line_id,product_code,before_packages,
      before_weight_grams,after_packages,after_weight_grams,cancelled_packages,cancelled_weight_grams,line_reason)
     VALUES(?,?,?,?,?,?,?,?,?,?,?)`,
    [
      input.changeId,
      input.operation,
      input.lineId,
      input.productCode,
      input.beforePackages ?? null,
      input.beforeWeightGrams ?? null,
      input.afterPackages ?? null,
      input.afterWeightGrams ?? null,
      input.cancelledPackages ?? null,
      input.cancelledWeightGrams ?? null,
      input.reason ?? null,
    ],
  );
}

async function addLine(db: Database, orderId: string, changeId: string, change: Extract<PlanChangeLine, { kind: 'add_line' }>) {
  const order = await getOrder(db, orderId);
  ensure(order.ownerCode, 'OWNER_MISSING', '出库单缺少货主，不能新增规格行');
  const product = await activeProduct(db, change.productCode, order.ownerCode ?? undefined);
  await requireInventoryProduct(db, product.code);
  const binding = (await p53CapabilityReady(db))
    ? await db.get('SELECT capability_version_id FROM outbound_orders WHERE id=?', [orderId])
    : undefined;
  const measure = await resolveNewLineMeasure(
    db,
    {
      measureMode: change.measureMode,
      batchId: change.batchId,
      grade: change.grade,
    },
    {
      ownerCode: String(order.ownerCode),
      productCode: product.code,
      productId: product.id,
      capabilityVersionId: binding?.capability_version_id == null ? null : String(binding.capability_version_id),
      expectPieceWeights: false,
      // P13-WX D3：出库计划变更新增行同样允许仅指定等级（批次不限）。
      allowGradeWithoutBatch: true,
    },
  );
  const meta = await db.get('SELECT model,package_type FROM master_products WHERE code=?', [product.code]);
  const customFields = await resolveCustomFieldValues(db, 'outbound_line', undefined);
  const lineId = randomUUID();
  const position = Number(
    (await db.get('SELECT COALESCE(MAX(line_position),0)+1 AS n FROM outbound_lines WHERE order_id=?', [orderId]))?.n ??
      1,
  );
  await db.run(
    `INSERT INTO outbound_lines
      (id,order_id,owner_code,product_code,product_id,product_name,product_model_snapshot,package_type_snapshot,
       measure_mode,batch_id,batch_no_snapshot,grade,planned_packages,planned_weight_tonnes,line_position,
       contract_no,memo,custom_fields,origin,added_change_id)
     VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,'added',?)`,
    [
      lineId,
      orderId,
      String(order.ownerCode),
      product.code,
      product.id,
      product.name,
      meta?.model == null ? null : String(meta.model),
      meta?.package_type == null ? null : String(meta.package_type),
      measure.measureMode,
      measure.batchId,
      measure.batchNo,
      measure.grade,
      change.plannedPackages,
      gramsToDecimal(change.plannedWeightGrams),
      position,
      change.contractNo ?? null,
      change.memo ?? null,
      customFieldsJson(customFields),
      changeId,
    ],
  );
  await syncCustomFieldIndex(db, 'outbound_line', lineId, customFields);
  await addChangeLine(db, {
    changeId,
    operation: 'add_line',
    lineId,
    productCode: product.code,
    afterPackages: change.plannedPackages,
    afterWeightGrams: change.plannedWeightGrams,
  });
  return { lineId, productCode: product.code };
}

export async function changeOutboundPlan(
  db: Database,
  orderId: string,
  raw: unknown,
  key: string,
  actor: Actor,
) {
  const input: PlanChangeInput = planChangeInputSchema.parse(raw);
  return db.transaction(async (tx) => {
    if (!(await p51Ready(tx)))
    throw new AppError('SCHEMA_NOT_MIGRATED', '当前系统版本暂不支持计划变更，请联系系统维护人员。', 409);
    await lockInventoryWriter(tx);
    await lockPlan(tx, orderId);
    const previous = await replayCommand(
      tx,
      'outbound.plan-change',
      key,
      { orderId, ...input },
      actor,
      planChangeResultSchema,
    );
    if (previous) return previous;
    const before = await getOrder(tx, orderId);
    const header = await tx.get('SELECT source_id FROM outbound_orders WHERE id=?', [orderId]);
    ensure(header?.source_id === null, 'LEGACY_ORDER', '历史出库单只读，不能变更计划');
    ensure(['open', 'partially_shipped'].includes(before.status), 'PLAN_CLOSED', '单据已结单，不能变更计划');
    checkRevision(before, input);
    const change = await insertChangeHeader(tx, {
      orderId,
      reason: input.reason,
      baseRevision: before.revision,
      actor,
    });
    const loaded = await loadedByLine(tx, orderId);
    const seen = new Set<string>();
    const touched: Array<Record<string, unknown>> = [];
    const pendingEnds: Array<{ lineId: string }> = [];
    for (const [index, item] of input.changes.entries()) {
      if (item.kind === 'add_line') {
        const added = await addLine(tx, orderId, change.id, item);
        touched.push({ kind: item.kind, lineId: added.lineId, productCode: added.productCode });
        continue;
      }
      if (seen.has(item.lineId))
        throw new AppError('PLAN_CHANGE_DUPLICATE_LINE', '同一行在一次变更中只能出现一次', 422, {
          path: ['changes', index, 'lineId'],
        });
      seen.add(item.lineId);
      if (item.kind === 'end_pending') {
        pendingEnds.push({ lineId: item.lineId });
        continue;
      }
      const line = before.lines.find((candidate) => candidate.id === item.lineId);
      if (!line)
        throw new AppError('PLAN_LINES_INVALID', '变更行不属于当前出库单', 422, {
          path: ['changes', index, 'lineId'],
        });
      if (line.pendingClosed) throw new AppError('LINE_ALREADY_CLOSED', '该行已结束待发，不能再增减计划', 409);
      const effective = before.corrections?.lines.find((entry) => entry.originalLineId === line.id)?.effective;
      const shippedPackages = effective?.packages ?? line.actualPackages;
      const shippedWeightGrams = effective?.weightGrams ?? line.actualWeightGrams;
      if (item.plannedPackages < shippedPackages || item.plannedWeightGrams < shippedWeightGrams)
        throw new AppError('PLAN_BELOW_SHIPPED', '计划数量不能小于该行有效已发数量', 422, {
          lineId: line.id,
          path: ['changes', index],
        });
      const loading = loaded.get(line.id) ?? { packages: 0, weightGrams: 0 };
      if (item.plannedPackages < loading.packages || item.plannedWeightGrams < loading.weightGrams)
        throw new AppError('PLAN_BELOW_LOADED', '计划数量不能小于当前趟已装数量', 422, {
          lineId: line.id,
          path: ['changes', index],
        });
      await tx.run(
        'UPDATE outbound_lines SET planned_packages=?,planned_weight_tonnes=? WHERE id=? AND order_id=?',
        [item.plannedPackages, gramsToDecimal(item.plannedWeightGrams), line.id, orderId],
      );
      await addChangeLine(tx, {
        changeId: change.id,
        operation: item.kind,
        lineId: line.id,
        productCode: line.productCode,
        beforePackages: line.plannedPackages,
        beforeWeightGrams: line.plannedWeightGrams,
        afterPackages: item.plannedPackages,
        afterWeightGrams: item.plannedWeightGrams,
      });
      touched.push({
        kind: item.kind,
        lineId: line.id,
        beforePackages: line.plannedPackages,
        beforeWeightGrams: line.plannedWeightGrams,
        afterPackages: item.plannedPackages,
        afterWeightGrams: item.plannedWeightGrams,
      });
    }
    if (pendingEnds.length) {
      const current = await getOrder(tx, orderId);
      const remainingById = new Map(
        current.lines.map((item) => [
          item.id,
          { packages: item.remainingPackages, weightGrams: item.remainingWeightGrams },
        ]),
      );
      for (const end of pendingEnds) {
        const line = current.lines.find((candidate) => candidate.id === end.lineId);
        if (!line) throw new AppError('PLAN_LINES_INVALID', '变更行不属于当前出库单', 422);
        const remaining = remainingById.get(line.id)!;
        if (line.pendingClosed) throw new AppError('LINE_ALREADY_CLOSED', '该行已结束待发', 409);
        if (remaining.packages === 0 && remaining.weightGrams === 0)
          throw new AppError('LINE_ALREADY_CLOSED', '该行已无待发数量', 409);
        const loading = loaded.get(line.id) ?? { packages: 0, weightGrams: 0 };
        if (loading.packages > 0 || loading.weightGrams > 0)
    throw new AppError('LINE_HAS_ACTIVE_ITEMS', '本趟已登记这行货物。请核对装车记录，处理错记或完成本趟发货后再结束待发。', 409, {
            lineId: line.id,
          });
        const otherRemaining = [...remainingById.entries()]
          .filter(([id]) => id !== line.id)
          .reduce(
            (sum, [, item]) => ({
              packages: sum.packages + item.packages,
              weightGrams: sum.weightGrams + item.weightGrams,
            }),
            { packages: 0, weightGrams: 0 },
          );
        if (otherRemaining.packages === 0 && otherRemaining.weightGrams === 0)
    throw new AppError('SHORT_CLOSE_ADMIN_REQUIRED', '这是最后一行待发货物。如剩余货物不再发出，请联系管理员办理整单短关。', 409, {
            lineId: line.id,
          });
        const now = sqlDate(new Date().toISOString());
        await tx.run(
          `INSERT INTO outbound_line_closures(id,order_id,line_id,plan_change_id,cancelled_packages,
            cancelled_weight_grams,reason,closed_by,closed_at) VALUES(?,?,?,?,?,?,?,?,?)`,
          [
            randomUUID(),
            orderId,
            line.id,
            change.id,
            remaining.packages,
            remaining.weightGrams,
            input.reason,
            actor.username,
            now,
          ],
        );
        await addChangeLine(tx, {
          changeId: change.id,
          operation: 'end_pending',
          lineId: line.id,
          productCode: line.productCode,
          beforePackages: line.plannedPackages,
          beforeWeightGrams: line.plannedWeightGrams,
          cancelledPackages: remaining.packages,
          cancelledWeightGrams: remaining.weightGrams,
          reason: input.reason,
        });
        touched.push({
          kind: 'end_pending',
          lineId: line.id,
          cancelledPackages: remaining.packages,
          cancelledWeightGrams: remaining.weightGrams,
        });
        if (current.ownerCode)
          await markLineCancelledImpact(tx, {
            orderId,
            ownerCode: String(current.ownerCode),
            lineId: line.id,
            reason: input.reason,
          });
        remainingById.set(line.id, { packages: 0, weightGrams: 0 });
      }
    }
    await tx.run('UPDATE outbound_orders SET revision=revision+1 WHERE id=?', [orderId]);
    await audit(tx, actor, {
      action: 'outbound.plan-change',
      targetId: orderId,
      before: { revision: before.revision, plannedPackages: before.plannedPackages, plannedWeightGrams: before.plannedWeightGrams },
      after: {
        changeId: change.id,
        changeNo: change.changeNo,
        reason: input.reason,
        changes: touched,
      },
    });
    const order = await getOrder(tx, orderId);
    const result = { changeId: change.id, changeNo: change.changeNo, order };
    await saveCommand(tx, 'outbound.plan-change', key, { orderId, ...input }, actor, result);
    return result;
  });
}
