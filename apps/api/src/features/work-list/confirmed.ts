import type { Database } from '../../db/mysql.ts';
import { p51Ready } from '../../db/schema-support.ts';
import type { WorkListConfirmed, WorkListContext } from '@wms/contracts';
import { readCorrections } from '../corrections/read.ts';
import { effectiveShipment } from '../corrections/effective.ts';
import { shipmentBasis } from '../corrections/shipment-basis.ts';

export interface ConfirmedSession {
  id: string;
  orderId: string;
  tripId: string | null;
  status: 'open' | 'closed';
}
export interface ConfirmedLine {
  id: string;
}

/** matched=false 的标准形状：订单级与每一原行数量都是 null（不是 0，不伪造待确认）。 */
export function unmatchedConfirmed(lines: ConfirmedLine[]): WorkListConfirmed {
  return {
    matched: false,
    packages: null,
    weightGrams: null,
    lines: lines.map((line) => ({ lineId: line.id, packages: null, weightGrams: null })),
  };
}

/**
 * P13-WX R3（§9.1）：服务端按「同趟 + 同原行 + 唯一作业版本」计算有效确认实发。
 *
 * 可靠对应的全部必要条件缺一不可：
 * 1. 当前 session 有 tripId，且 session.status='closed'；
 * 2. 该 trip 属于本单且 status='confirmed'（取消/活动趟都不算）；
 * 3. 该 trip 确有确认发货（outbound_shipments.trip_id = 该 trip）；
 * 4. 该 trip 只有一个工作会话（该 session 本身），作业版本可唯一归因；多作业次一律不匹配；
 * 5. 数量只取「该趟发货行 + 有效更正」：effectiveShipment = 原发货 + 非 offset 更正的差额；
 *    offset（撤销）更正不计入有效差额，撤销后回到原发货值；绝不读取整单累计 actual。
 * 任一条件不满足 → matched=false，全部数量为 null。
 */
export async function readWorkListConfirmed(
  db: Database,
  orderId: string,
  lines: ConfirmedLine[],
  session: ConfirmedSession | null,
): Promise<WorkListConfirmed> {
  const unmatched = () => unmatchedConfirmed(lines);
  if (!session || session.status !== 'closed' || !session.tripId) return unmatched();
  if (!(await p51Ready(db))) return unmatched();
  const trip = await db.get('SELECT id,status FROM outbound_trips WHERE id=? AND order_id=?', [
    session.tripId,
    orderId,
  ]);
  if (!trip || String(trip.status) !== 'confirmed') return unmatched();
  const tripSessions = await db.all('SELECT id FROM outbound_work_sessions WHERE trip_id=? AND order_id=?', [
    session.tripId,
    orderId,
  ]);
  if (tripSessions.length !== 1 || String(tripSessions[0]!.id) !== session.id) return unmatched();
  const shipments = await db.all('SELECT id FROM outbound_shipments WHERE order_id=? AND trip_id=?', [
    orderId,
    session.tripId,
  ]);
  if (!shipments.length) return unmatched();
  const shipmentIds = new Set(shipments.map((row) => String(row.id)));
  const basis = (await shipmentBasis(db, orderId)).filter((sh) => shipmentIds.has(sh.shipmentId));
  if (!basis.length) return unmatched();
  let records;
  try {
    records = await readCorrections(db, { kind: 'outbound', id: orderId });
  } catch {
    // 更正证据异常/缺失时不能拿原始 actual 冒充有效实发：按不可核对处理。
    return unmatched();
  }
  const byLine = new Map<string, { packages: number; weightGrams: number }>();
  for (const sh of basis) {
    const effective = effectiveShipment(sh, records).effective;
    const current = byLine.get(sh.lineId) ?? { packages: 0, weightGrams: 0 };
    current.packages += effective.packages;
    current.weightGrams += effective.weightGrams;
    byLine.set(sh.lineId, current);
  }
  if ([...byLine.values()].some((qty) => qty.packages < 0 || qty.weightGrams < 0)) return unmatched();
  let packages = 0;
  let weightGrams = 0;
  const confirmedLines = lines.map((line) => {
    const qty = byLine.get(line.id) ?? { packages: 0, weightGrams: 0 };
    packages += qty.packages;
    weightGrams += qty.weightGrams;
    return { lineId: line.id, packages: qty.packages, weightGrams: qty.weightGrams };
  });
  return { matched: true, packages, weightGrams, lines: confirmedLines };
}

/**
 * 当前活动趟/最新作业次上下文：客户端发现服务端已换车、换趟、确认或取消时可刷新提示。
 * 只读；不参与写校验（写校验以 expectedTripId/expectedTripVehicleNo 为准）。
 */
export async function readWorkListContext(db: Database, orderId: string): Promise<WorkListContext> {
  if (!(await p51Ready(db))) {
    const latest = await db.get(
      'SELECT id,attempt_no AS attemptNo,status FROM outbound_work_sessions WHERE order_id=? ORDER BY attempt_no DESC LIMIT 1',
      [orderId],
    );
    return {
      activeTrip: null,
      latestSession: latest
        ? {
            id: String(latest.id),
            attemptNo: Number(latest.attemptNo),
            status: String(latest.status) === 'open' ? 'open' : 'closed',
            tripId: null,
            tripNo: null,
            tripVehicleNo: null,
          }
        : null,
    };
  }
  const active = await db.get(
    `SELECT id,trip_no AS tripNo,vehicle_no AS vehicleNo,status FROM outbound_trips
     WHERE order_id=? AND status IN ('loading','weight_pending') ORDER BY trip_no DESC LIMIT 1`,
    [orderId],
  );
  const latest = await db.get(
    `SELECT ws.id,ws.attempt_no AS attemptNo,ws.status,ws.trip_id AS tripId,t.trip_no AS tripNo,
       t.vehicle_no AS tripVehicleNo
     FROM outbound_work_sessions ws LEFT JOIN outbound_trips t ON t.id=ws.trip_id
     WHERE ws.order_id=? ORDER BY ws.attempt_no DESC LIMIT 1`,
    [orderId],
  );
  const status = (value: unknown): 'loading' | 'weight_pending' | 'confirmed' | 'cancelled' =>
    value === 'weight_pending' || value === 'confirmed' || value === 'cancelled' ? value : 'loading';
  return {
    activeTrip: active
      ? {
          id: String(active.id),
          tripNo: Number(active.tripNo),
          vehicleNo: String(active.vehicleNo ?? ''),
          status: status(active.status),
        }
      : null,
    latestSession: latest
      ? {
          id: String(latest.id),
          attemptNo: Number(latest.attemptNo),
          status: String(latest.status) === 'open' ? 'open' : 'closed',
          tripId: latest.tripId == null ? null : String(latest.tripId),
          tripNo: latest.tripNo == null ? null : Number(latest.tripNo),
          tripVehicleNo: latest.tripVehicleNo == null ? null : String(latest.tripVehicleNo),
        }
      : null,
  };
}
