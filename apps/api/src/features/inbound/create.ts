import { randomUUID } from 'node:crypto';
import { createInboundSchema, inboundReceiptSchema, type CreateInbound } from '@wms/contracts';
import type { Database } from '../../db/mysql.ts';
import { gramsToDecimal } from '../../db/weight.ts';
import { sqlDate } from '../../db/dates.ts';
import { audit, type Actor } from '../../shared/audit.ts';
import { AppError } from '../../shared/errors.ts';
import { replayCommand, saveCommand } from '../../shared/idempotency.ts';
import { activeMaster, activeProduct } from '../master-data/catalogs.ts';
import { resolveDocumentVehicle } from '../master-data/vehicles.ts';
import { customFieldsJson, resolveCustomFieldValues } from '../custom-fields/values.ts';
import { syncCustomFieldIndex } from '../custom-fields/index-store.ts';
import { resolveNewLineMeasure } from '../document-lines/measure.ts';
import { getInbound } from './repository.ts';
import { allocateNumber } from '../document-numbering/service.ts';
import { requireInventoryProduct } from '../inventory/posting.ts';
import { validateBusinessDate } from '../business-date/policy.ts';
import { assertPeriodsOpen } from '../accounting-periods/guard.ts';
import { captureInboundSnapshots } from './snapshots.ts';
import { currentCapabilityVersionId } from '../owner-capability/service.ts';
import { p53CapabilityReady } from '../../db/schema-support.ts';

export async function createInbound(db: Database, input: CreateInbound, key: string, actor: Actor) {
  const payload = createInboundSchema.parse(input);
  const ownerCode = payload.ownerCode ?? payload.supplierCode!;
  try {
    return await db.transaction(async (tx) => {
      await tx.get("SELECT value FROM app_meta WHERE meta_key='identity' FOR UPDATE");
      const replay = await replayCommand(tx, 'inbound.create', key, payload, actor, inboundReceiptSchema);
      if (replay) return replay;
      const date = validateBusinessDate(payload);
      // P3-0d t6：关账月不得再建待确认入库单；显式/默认业务日期落到 closed 期间一律 409，零写入。
      await assertPeriodsOpen(tx, [date.businessDate]);
      // P1-3 releases G0: every active owner is selectable, and the request must name one.
      const owner = await activeMaster(tx, 'owners', ownerCode);
      const warehouse = await activeMaster(tx, 'warehouses', payload.warehouseCode);
      const products = await Promise.all(
        payload.lines.map((line) => activeProduct(tx, line.productCode, owner.code)),
      );
      const id = randomUUID();
      const createdAt = sqlDate(new Date().toISOString());
      const receiptNo = await allocateNumber(tx, 'inbound', payload.receiptNo, date.businessDate.replaceAll('-', ''));
      const vehicle = payload.vehicleNo ? await resolveDocumentVehicle(tx, payload.vehicleNo, actor) : null;
      // P5-3：入库单在创建时绑定货主当前作业设置版本；无版本写 NULL（历史单不回溯）。
      // 旧库（未应用 055）没有该列，保持原 INSERT 不变。
      const capabilityReady = await p53CapabilityReady(tx);
      const capabilityVersionId = capabilityReady ? await currentCapabilityVersionId(tx, owner.code) : null;
      // 自定义字段（P2-4）：按定义校验后才落库；必填缺失/未知键在此 422，事务内不写任何行。
      const headerFields = await resolveCustomFieldValues(tx, 'inbound_header', payload.customFields);
      await tx.run(
        `INSERT INTO inbound_receipts(id,receipt_no,owner_code,warehouse_code,bill_type,container_no,memo,created_by,created_at,business_date,vehicle_id,vehicle_no,delivery_no,status,posting_state,custom_fields${capabilityReady ? ',capability_version_id' : ''})
        VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,'pending','pending',?${capabilityReady ? ',?' : ''})`,
        [
          id,
          receiptNo,
          owner.code,
          warehouse.code,
          payload.billType,
          payload.containerNo || null,
          payload.memo ?? null,
          actor.username,
          createdAt,
          date.businessDate,
          vehicle?.id ?? null,
          vehicle?.plate ?? null,
          payload.deliveryNo || null,
          customFieldsJson(headerFields),
          ...(capabilityReady ? [capabilityVersionId] : []),
        ],
      );
      await addLines(tx, id, payload, owner.code, products, capabilityVersionId);
      // P2-5：字段值与搜索索引同一事务；可搜索字段写索引，其余字段只有 JSON 值。
      await syncCustomFieldIndex(tx, 'inbound_header', id, headerFields);
      if (vehicle) await recordInboundVehicleUse(tx, vehicle.id, id);
      await captureInboundSnapshots(tx, id, payload);
      const after = await getInbound(tx, id);
      await audit(tx, actor, {
        action: 'inbound.create',
        targetId: id,
        before: null,
        after: { ...after, businessDateConfirmation: date },
      });
      await saveCommand(tx, 'inbound.create', key, payload, actor, after);
      return after;
    });
  } catch (error) {
    if (duplicate(error)) throw new AppError('RECEIPT_NO_EXISTS', '入库单号已存在');
    throw error;
  }
}
async function recordInboundVehicleUse(db: Database, vehicleId: string, receiptId: string) {
  const params = [vehicleId, receiptId];
  if (await db.get('SELECT 1 FROM inbound_vehicle_uses WHERE vehicle_id=? AND receipt_id=?', params)) return;
  await db.run(
    'INSERT INTO inbound_vehicle_uses(vehicle_id,receipt_id,created_at) VALUES(?,?,UTC_TIMESTAMP(3))',
    params,
  );
  await db.run('UPDATE master_vehicles SET use_count=use_count+1,last_used_at=UTC_TIMESTAMP(3) WHERE id=?', [
    vehicleId,
  ]);
}
async function addLines(
  db: Database,
  id: string,
  input: CreateInbound,
  ownerCode: string,
  products: { code: string; name: string; id: string; active: true }[],
  capabilityVersionId: string | null,
): Promise<void> {
  for (const [index, line] of input.lines.entries()) {
    const product = products[index]!;
    await requireInventoryProduct(db, product.code);
    const weight = gramsToDecimal(line.weightGrams);
    // P3-3a：批次必须属于本单货主与该行商品；按件重行必须有件重明细（件数=包数、合计=总重量）。
    const measure = await resolveNewLineMeasure(db, line, {
      ownerCode,
      productCode: product.code,
      productId: product.id,
      capabilityVersionId,
      expectPieceWeights: true,
    });
    const customFields = await resolveCustomFieldValues(db, 'inbound_line', line.customFields);
    const lineId = `${id}-${String(index + 1).padStart(2, '0')}`;
    await db.run(
      `INSERT INTO inbound_lines(id,receipt_id,owner_code,product_code,product_id,batch_id,batch_no_snapshot,grade,measure_mode,piece_weights_json,packages,weight_tonnes,memo,custom_fields)
      VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      [
        lineId,
        id,
        ownerCode,
        product.code,
        product.id,
        measure.batchId,
        measure.batchNo,
        measure.grade,
        measure.measureMode,
        measure.pieceWeightsGrams.length ? JSON.stringify(measure.pieceWeightsGrams) : null,
        line.packages,
        weight,
        line.memo || null,
        customFieldsJson(customFields),
      ],
    );
    await syncCustomFieldIndex(db, 'inbound_line', lineId, customFields);
  }
}
function duplicate(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === 'ER_DUP_ENTRY';
}
