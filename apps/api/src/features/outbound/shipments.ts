import { randomUUID } from 'node:crypto';
import { type Detail, type LineDisposition } from '@wms/contracts';
import type { Database } from '../../db/mysql.ts';
import type { Actor } from '../../shared/audit.ts';
import { AppError } from '../../shared/errors.ts';
import { p51Ready, shipmentDispositionReady } from '../../db/schema-support.ts';
import type { ResolvedActualLine } from './actuals.ts';

/** 旧库（未应用 052）没有 line_disposition 列：not_shipped 必须 fail closed，shipped 照旧。 */
export async function ensureShipmentDispositionSupported(
  db: Database,
  lines: Array<{ disposition: LineDisposition }>,
): Promise<void> {
  if (lines.some((line) => line.disposition === 'not_shipped') && !(await shipmentDispositionReady(db)))
    throw new AppError('SCHEMA_NOT_MIGRATED', '当前数据库未应用 052，不能登记本趟未装；请先完成迁移', 409);
}
export async function createShipment(
  db: Database,
  order: Detail,
  lines: ResolvedActualLine[],
  operationId: string,
  actor: Actor,
  tripId?: string | null,
) {
  const dispositionReady = await shipmentDispositionReady(db);
  const tripReady = tripId != null && (await p51Ready(db));
  const id = randomUUID();
  const seq = Number(
    (await db.get('SELECT COALESCE(MAX(seq),0)+1 AS seq FROM outbound_shipments WHERE order_id=?', [order.id]))?.seq,
  );
  if (tripReady)
    await db.run(
      `INSERT INTO outbound_shipments(id,order_id,trip_id,seq,vehicle_no,shipped_at,business_date,operator,operation_id)
      VALUES(?,?,?,?,?,UTC_TIMESTAMP(3),COALESCE(?,DATE(UTC_TIMESTAMP()+INTERVAL 8 HOUR)),?,?)`,
      [id, order.id, tripId, seq, order.vehicleNo, order.businessDate, actor.username, operationId],
    );
  else
    await db.run(
      `INSERT INTO outbound_shipments(id,order_id,seq,vehicle_no,shipped_at,business_date,operator,operation_id)
      VALUES(?,?,?,?,UTC_TIMESTAMP(3),COALESCE(?,DATE(UTC_TIMESTAMP()+INTERVAL 8 HOUR)),?,?)`,
      [id, order.id, seq, order.vehicleNo, order.businessDate, actor.username, operationId],
    );
  for (const line of lines) {
    if (dispositionReady)
      await db.run(
        `INSERT INTO outbound_shipment_lines(shipment_id,order_line_id,line_disposition,packages,weight_grams,
        overage_reason,not_shipped_reason) VALUES(?,?,?,?,?,?,?)`,
        [
          id,
          line.lineId,
          line.disposition,
          line.actualPackages,
          line.actualWeightGrams,
          line.overageReason ?? null,
          line.notShippedReason,
        ],
      );
    else
      await db.run(
        `INSERT INTO outbound_shipment_lines(shipment_id,order_line_id,packages,weight_grams,overage_reason)
        VALUES(?,?,?,?,?)`,
        [id, line.lineId, line.actualPackages, line.actualWeightGrams, line.overageReason ?? null],
      );
    const scan = order.lines.find((item) => item.id === line.lineId)!;
    await db.run(
      'UPDATE outbound_lines SET scan_packages=COALESCE(scan_packages,?),scan_weight_grams=COALESCE(scan_weight_grams,?) WHERE id=?',
      [scan.scanPackages ?? 0, scan.scanWeightGrams ?? 0, line.lineId],
    );
  }
  return id;
}
export function shipmentStockChanges(
  order: Detail,
  lines: Array<{
    lineId: string;
    actualPackages: number;
    actualWeightGrams: number;
    lineDisposition?: LineDisposition;
    disposition?: LineDisposition;
  }>,
) {
  const ownerCode = order.ownerCode;
  if (!ownerCode) throw new AppError('OWNER_MISSING', '出库单缺少货主，无法扣减库存', 409);
  const totals = new Map<
    string,
    { ownerCode: string; productCode: string; packagesDelta: number; weightDeltaGrams: number }
  >();
  for (const line of lines) {
    if ((line.disposition ?? line.lineDisposition) === 'not_shipped') continue;
    if (line.actualPackages === 0 && line.actualWeightGrams === 0) continue;
    const source = order.lines.find((item) => item.id === line.lineId)!;
    // P3-3b2a：件重行只扣桶层，不进聚合层；同一商品两层拆行时也不能把件数并入聚合包数。
    if (source.measureMode === 'piece_weight') continue;
    const productCode = source.productCode;
    const total = totals.get(productCode) ?? { ownerCode, productCode, packagesDelta: 0, weightDeltaGrams: 0 };
    total.packagesDelta -= line.actualPackages;
    total.weightDeltaGrams -= line.actualWeightGrams;
    totals.set(productCode, total);
  }
  return [...totals.values()];
}
