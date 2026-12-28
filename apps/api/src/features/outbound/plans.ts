import { randomUUID } from 'node:crypto';
import {
  createOutboundPlanSchema,
  detailSchema,
  editOutboundPlanSchema,
  type OutboundPlanFields,
} from '@wms/contracts';
import type { Database } from '../../db/mysql.ts';
import { gramsToDecimal } from '../../db/weight.ts';
import { sqlDate } from '../../db/dates.ts';
import { audit, type Actor } from '../../shared/audit.ts';
import { AppError } from '../../shared/errors.ts';
import { checkRevision, lockPlan } from '../../shared/command.ts';
import { replayCommand, saveCommand } from '../../shared/idempotency.ts';
import { activeMaster, activeProduct } from '../master-data/catalogs.ts';
import { getOrder } from './repository.ts';
import { allocateNumber } from '../document-numbering/service.ts';
import { lockInventoryWriter } from '../inventory/operation.ts';
import { requireInventoryProduct } from '../inventory/posting.ts';
import { assertEditableHeader } from './edit-policy.ts';
import { validateBusinessDate } from '../business-date/policy.ts';
import { assertPeriodsOpen } from '../accounting-periods/guard.ts';
import { captureOutboundSnapshots, captureVehicle } from './snapshots.ts';
import { customFieldsJson, resolveCustomFieldValues } from '../custom-fields/values.ts';
import { syncCustomFieldIndex } from '../custom-fields/index-store.ts';
import { resolveEditedLineMeasure, resolveNewLineMeasure } from '../document-lines/measure.ts';
import { currentCapabilityVersionId } from '../owner-capability/service.ts';
import { p53CapabilityReady } from '../../db/schema-support.ts';

export async function createOutboundPlan(db: Database, input: OutboundPlanFields, key: string, actor: Actor) {
  const plan = createOutboundPlanSchema.parse(input);
  return db.transaction(async (tx) => {
    await lockNewCommand(tx);
    const replay = await replayCommand(tx, 'outbound.create', key, plan, actor, detailSchema);
    if (replay) return replay;
    const date = validateBusinessDate(plan);
    // P3-0d t6：关账月不得再建待确认出库计划；显式/默认业务日期落到 closed 期间一律 409，零写入。
    await assertPeriodsOpen(tx, [date.businessDate]);
    const references = await validateReferences(tx, plan);
    // P1-3 releases G0: the plan writes the owner the operator picked (never the default owner).
    const owner = await activeMaster(tx, 'owners', plan.ownerCode);
    const id = randomUUID();
    const createdAt = sqlDate(new Date().toISOString());
    const orderNo = await allocateNumber(tx, 'outbound', plan.orderNo, date.businessDate.replaceAll('-', ''));
    // 自定义字段（P2-4）：主表与明细都按定义校验后才落库。
    const headerFields = await resolveCustomFieldValues(tx, 'outbound_header', plan.customFields);
    // P5-3：出库计划在建单时绑定货主当前作业设置版本；无版本写 NULL。
    // 旧库（未应用 055）没有该列，保持原 INSERT 不变。
    const capabilityReady = await p53CapabilityReady(tx);
    const capabilityVersionId = capabilityReady ? await currentCapabilityVersionId(tx, owner.code) : null;
    try {
      await tx.run(
        `INSERT INTO outbound_orders(id,order_no,customer_name,customer_code,owner_code,owner_name_snapshot,warehouse_code,vehicle_no,memo,bill_type,container_no,created_at,business_date,custom_fields${capabilityReady ? ',capability_version_id' : ''})
        VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?${capabilityReady ? ',?' : ''})`,
        [
          id,
          orderNo,
          references.customer.name,
          references.customer.code,
          owner.code,
          owner.name,
          references.warehouse.code,
          plan.vehicleNo,
          plan.memo ?? null,
          plan.billType,
          plan.containerNo || null,
          createdAt,
          date.businessDate,
          customFieldsJson(headerFields),
          ...(capabilityReady ? [capabilityVersionId] : []),
        ],
      );
    } catch (error) {
      if (duplicate(error)) throw duplicateOrder();
      throw error;
    }
    await insertLines(tx, id, plan, owner.code, references.products, capabilityVersionId);
    // P2-5：字段值与搜索索引同一事务（明细索引在 insertLines 内写）。
    await syncCustomFieldIndex(tx, 'outbound_header', id, headerFields);
    await captureOutboundSnapshots(tx, { id, plan }, actor);
    const after = await getOrder(tx, id);
    await audit(tx, actor, {
      action: 'outbound.plan.create',
      targetId: id,
      before: null,
      after: { ...after, businessDateConfirmation: date },
    });
    await saveCommand(tx, 'outbound.create', key, plan, actor, after);
    return after;
  });
}
export async function editOutboundPlan(db: Database, id: string, input: unknown, key: string, actor: Actor) {
  const command = editOutboundPlanSchema.parse(input);
  return db.transaction(async (tx) => {
    // Serialize plan moves/edits with stocktake preview verification.
    await lockInventoryWriter(tx);
    await lockPlan(tx, id);
    const replay = await replayCommand(tx, 'outbound.edit', key, [id, command], actor, detailSchema);
    if (replay) return replay;
    const before = await getOrder(tx, id);
    // 计划行编辑按单据建单绑定版本校验显式模式（与 plan-changes 新行同口径；无绑定=旧单不阻断）。
    const binding = (await p53CapabilityReady(tx))
      ? await tx.get('SELECT capability_version_id FROM outbound_orders WHERE id=?', [id])
      : undefined;
    const boundVersionId = binding?.capability_version_id == null ? null : String(binding.capability_version_id);
    // The owner is frozen once the plan exists; only a client echoing the same owner is tolerated.
    if (command.plan.ownerCode && command.plan.ownerCode !== before.ownerCode)
      throw new AppError('OWNER_NOT_EDITABLE', '货主在保存后不可修改', 422);
    await assertEditableHeader(tx, before, command.plan);
    checkRevision(before, command);
    if (command.plan.vehicleNo !== before.vehicleNo)
      await captureVehicle(tx, { id, plate: command.plan.vehicleNo }, actor);
    // 未提交自定义字段时保持原值；提交时整体替换启用字段，停用字段历史值保留。
    const headerFields =
      command.plan.customFields === undefined
        ? before.customFields
        : await resolveCustomFieldValues(tx, 'outbound_header', command.plan.customFields, before.customFields);
    await tx.run(
      'UPDATE outbound_orders SET vehicle_no=?,memo=?,bill_type=?,container_no=?,custom_fields=?,revision=revision+1 WHERE id=?',
      [
        command.plan.vehicleNo,
        command.plan.memo === undefined ? before.memo : command.plan.memo,
        command.plan.billType === undefined ? before.billType : command.plan.billType,
        command.plan.containerNo === undefined ? before.containerNo : command.plan.containerNo || null,
        customFieldsJson(headerFields),
        id,
      ],
    );
    const editedLines = command.plan.lines ?? [];
    const usedPreviousIds = new Set<string>();
    for (const [index, line] of editedLines.entries()) {
      const previous = 'id' in line ? before.lines.find((candidate) => candidate.id === line.id) : before.lines[index];
      if (!previous)
        throw new AppError(
          'PLAN_LINES_INVALID',
          '要修改的明细行不存在或已被删除，请刷新单据后重试',
          422,
          { index, ...('id' in line ? { lineId: line.id } : {}) },
        );
      if (usedPreviousIds.has(previous.id))
        throw new AppError(
          'PLAN_LINES_INVALID',
          '同一明细行不能在本次保存中重复提交',
          422,
          { index, lineId: previous.id },
        );
      usedPreviousIds.add(previous.id);
      const lineFields =
        line.customFields === undefined
          ? previous.customFields
          : await resolveCustomFieldValues(tx, 'outbound_line', line.customFields, previous.customFields);
      const lineIdentity =
        line.measureMode === undefined
          ? undefined
          : await tx.get('SELECT product_id FROM outbound_lines WHERE id=?', [previous.id]);
      // P3-3a：批次/等级/计量模式按行维护；未提交的字段保持原值，切换批次时才重新校验归属与启用状态。
      const measure = await resolveEditedLineMeasure(
        tx,
        { measureMode: line.measureMode, batchId: line.batchId, grade: line.grade },
        {
          measureMode: previous.measureMode,
          batchId: previous.batchId,
          batchNo: previous.batchNo,
          grade: previous.grade,
          pieceWeightsGrams: [],
        },
        {
          ownerCode: String(before.ownerCode),
          productCode: previous.productCode,
          productId: lineIdentity?.product_id == null ? undefined : String(lineIdentity.product_id),
          capabilityVersionId: boundVersionId,
          expectPieceWeights: false,
          // P13-WX D3：出库计划行的批次/等级是独立限制，允许仅指定等级（批次不限）。
          allowGradeWithoutBatch: true,
        },
      );
      await tx.run(
        `UPDATE outbound_lines SET contract_no=?,memo=?,custom_fields=?,measure_mode=?,batch_id=?,batch_no_snapshot=?,grade=?
        WHERE id=? AND order_id=?`,
        [
          line.contractNo === undefined ? previous.contractNo : line.contractNo || null,
          line.memo === undefined ? previous.memo : line.memo || null,
          customFieldsJson(lineFields),
          measure.measureMode,
          measure.batchId,
          measure.batchNo,
          measure.grade,
          previous.id,
          id,
        ],
      );
      // P2-5：明细字段值变更后同事务刷新索引（未提交字段时不动索引）。
      if (line.customFields !== undefined) await syncCustomFieldIndex(tx, 'outbound_line', previous.id, lineFields);
    }
    // P2-5：主表字段值变更后同事务刷新索引。
    await syncCustomFieldIndex(tx, 'outbound_header', id, headerFields);
    const after = await getOrder(tx, id);
    await audit(tx, actor, { action: 'outbound.plan.update', targetId: id, before, after });
    await saveCommand(tx, 'outbound.edit', key, [id, command], actor, after);
    return after;
  });
}
async function validateReferences(db: Database, plan: OutboundPlanFields) {
  const customer = await activeMaster(db, 'customers', plan.customerCode);
  const warehouse = await activeMaster(db, 'warehouses', plan.warehouseCode);
  const products = await Promise.all(
    plan.lines.map((line) => activeProduct(db, line.productCode, plan.ownerCode)),
  );
  for (const product of products) await requireInventoryProduct(db, product.code);
  return { customer, warehouse, products };
}
async function insertLines(
  db: Database,
  id: string,
  plan: OutboundPlanFields,
  ownerCode: string,
  products: { code: string; name: string; id: string; active: true }[],
  capabilityVersionId: string | null,
): Promise<void> {
  for (const [index, line] of plan.lines.entries()) {
    const customFields = await resolveCustomFieldValues(db, 'outbound_line', line.customFields);
    // P3-3a：批次必须属于本单货主与该行商品；出库计划行不存件重明细，只校模式与批次组合。
    const measure = await resolveNewLineMeasure(db, line, {
      ownerCode,
      productCode: products[index]!.code,
      productId: products[index]!.id,
      capabilityVersionId,
      expectPieceWeights: false,
      // P13-WX D3：出库计划行允许仅指定等级（批次不限）；入库仍保持等级依附批次。
      allowGradeWithoutBatch: true,
    });
    const lineId = randomUUID();
    await db.run(
      `INSERT INTO outbound_lines
    (id,order_id,owner_code,product_code,product_id,product_name,measure_mode,batch_id,batch_no_snapshot,grade,planned_packages,planned_weight_tonnes,line_position,contract_no,memo,custom_fields)
    VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      [
        lineId,
        id,
        ownerCode,
        products[index]!.code,
        products[index]!.id,
        products[index]!.name,
        measure.measureMode,
        measure.batchId,
        measure.batchNo,
        measure.grade,
        line.plannedPackages,
        gramsToDecimal(line.plannedWeightGrams),
        index + 1,
        line.contractNo || null,
        line.memo || null,
        customFieldsJson(customFields),
      ],
    );
    await syncCustomFieldIndex(db, 'outbound_line', lineId, customFields);
  }
}
async function lockNewCommand(db: Database): Promise<void> {
  await db.get("SELECT value FROM app_meta WHERE meta_key='identity' FOR UPDATE");
}
function duplicate(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === 'ER_DUP_ENTRY';
}
function duplicateOrder() {
  return new AppError('DUPLICATE_ORDER_NO', '出库单号已存在');
}
