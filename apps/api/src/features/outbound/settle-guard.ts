import type { OutboundSettleBlocker } from '@wms/contracts';
import type { Database } from '../../db/mysql.ts';
import { p51Ready } from '../../db/schema-support.ts';
import { AppError } from '../../shared/errors.ts';

/**
 * R1-F05/F06 整单结单前置守卫（只读；可在事务内调用）：
 * 存在以下任一未处理对象时，更正导致的自动结单 / 完成发货 / 整单短关一律 409 OUTBOUND_SETTLE_BLOCKED，
 * 返回结构化 blockers 与业务中文提示；调用方在事务内抛错 → 整笔回滚零写入。
 * - 活动趟（loading / weight_pending），含逐行草稿（trip_draft）；
 * - 待归行 outbound_pending_items（pending / assigned）；
 * - 未处理装车记录：仍归属活动趟（或旧库未绑定趟）的活动作业项 outbound_work_items(status='active')、
 *   开放作业会话 outbound_work_sessions(status='open')。已确认/已取消（结束）趟上的旧会话/旧作业项
 *   只是历史作业结果，不阻断合法更正、完成发货或短关（ER-01；端侧作业项始终不参与库存/实发来源）。
 */
const MAX_SHOWN_BLOCKERS = 20;
const MAX_ROWS = 60;

function tonnes(grams: number): string {
  return (grams / 1_000_000).toFixed(4);
}

export async function collectOutboundSettleBlockers(
  db: Database,
  orderId: string,
): Promise<{ blockers: OutboundSettleBlocker[]; total: number }> {
  const blockers: OutboundSettleBlocker[] = [];
  let total = 0;
  const take = (list: OutboundSettleBlocker[]) => {
    total += list.length;
    for (const item of list) if (blockers.length < MAX_SHOWN_BLOCKERS) blockers.push(item);
  };

  const p51 = await p51Ready(db);
  if (p51) {
    const activeTrips = await db.all(
      `SELECT t.id,t.trip_no AS tripNo,t.status,
        COALESCE(SUM(tl.packages),0) AS packages,COALESCE(SUM(tl.weight_grams),0) AS weightGrams
       FROM outbound_trips t LEFT JOIN outbound_trip_lines tl ON tl.trip_id=t.id
       WHERE t.order_id=? AND t.status IN ('loading','weight_pending')
       GROUP BY t.id,t.trip_no,t.status ORDER BY t.trip_no LIMIT ${MAX_ROWS}`,
      [orderId],
    );
    take(
      activeTrips.map((row) => ({
        kind: 'active_trip' as const,
        tripId: String(row.id),
        tripNo: Number(row.tripNo),
        status: row.status === 'weight_pending' ? ('weight_pending' as const) : ('loading' as const),
        packages: Number(row.packages),
        weightGrams: Number(row.weightGrams),
      })),
    );
    const drafts = await db.all(
      `SELECT t.id AS tripId,t.trip_no AS tripNo,tl.line_id AS lineId,tl.packages,tl.weight_grams AS weightGrams,
        ol.line_position AS linePosition,ol.product_name AS productName
       FROM outbound_trip_lines tl JOIN outbound_trips t ON t.id=tl.trip_id
       LEFT JOIN outbound_lines ol ON ol.id=tl.line_id
       WHERE tl.order_id=? AND t.status IN ('loading','weight_pending')
         AND (tl.disposition<>'unrecorded' OR tl.packages IS NOT NULL OR tl.weight_grams IS NOT NULL)
       ORDER BY t.trip_no,ol.line_position,tl.id LIMIT ${MAX_ROWS}`,
      [orderId],
    );
    take(
      drafts.map((row) => ({
        kind: 'trip_draft' as const,
        tripId: String(row.tripId),
        tripNo: Number(row.tripNo),
        ...(row.linePosition == null ? {} : { lineNo: Number(row.linePosition) + 1 }),
        ...(row.productName == null ? {} : { productName: String(row.productName) }),
        ...(row.packages == null ? {} : { packages: Number(row.packages) }),
        ...(row.weightGrams == null ? {} : { weightGrams: Number(row.weightGrams) }),
      })),
    );
    const pendingItems = await db.all(
      `SELECT p.id,p.trip_id AS tripId,t.trip_no AS tripNo,p.product_name_snapshot AS productName,p.barcode,
        p.pieces AS packages,p.weight_grams AS weightGrams,p.status
       FROM outbound_pending_items p JOIN outbound_trips t ON t.id=p.trip_id
       WHERE p.order_id=? AND p.status IN ('pending','assigned')
       ORDER BY t.trip_no,p.created_at,p.id LIMIT ${MAX_ROWS}`,
      [orderId],
    );
    take(
      pendingItems.map((row) => ({
        kind: 'pending_item' as const,
        tripId: String(row.tripId),
        tripNo: Number(row.tripNo),
        productName: String(row.productName),
        barcode: row.barcode == null ? null : String(row.barcode),
        packages: Number(row.packages),
        weightGrams: Number(row.weightGrams),
      })),
    );
  }

  const hasWorkTables = Boolean(await db.get("SHOW TABLES LIKE 'outbound_work_items'"));
  if (hasWorkTables) {
    // ER-01：趟已确认/取消后，finishTrip/换车只关闭会话，旧作业项仍保持 active 供历史追溯；
    // 它们不再属于任何未处理装车，不能永久阻断结单。仍关联 loading/weight_pending 活动趟或未绑定趟
    // （旧库/旧会话）的活动项/开放会话继续阻断；活动趟本身另由 active_trip/trip_draft 报出。
    const activeTripScope = p51
      ? `AND (ws.trip_id IS NULL OR EXISTS (
           SELECT 1 FROM outbound_trips wt WHERE wt.id=ws.trip_id AND wt.status IN ('loading','weight_pending')
         ))`
      : '';
    const workItems = await db.all(
      `SELECT wi.id,wi.line_no AS lineNo,wi.product_name AS productName,wi.barcode,
        wi.piece_count AS packages,wi.unit_weight_grams AS unitWeightGrams
       FROM outbound_work_items wi JOIN outbound_work_sessions ws ON ws.id=wi.session_id
       WHERE wi.order_id=? AND wi.status='active' ${activeTripScope}
       ORDER BY wi.recorded_at,wi.id LIMIT ${MAX_ROWS}`,
      [orderId],
    );
    take(
      workItems.map((row) => ({
        kind: 'work_item' as const,
        lineNo: Number(row.lineNo),
        productName: String(row.productName),
        packages: Number(row.packages),
        weightGrams: Number(row.packages) * Number(row.unitWeightGrams),
        barcode: row.barcode == null ? null : String(row.barcode),
      })),
    );
    const openSessions = await db.all(
      p51
        ? `SELECT ws.id,ws.attempt_no AS attemptNo FROM outbound_work_sessions ws
           WHERE ws.order_id=? AND ws.status='open' ${activeTripScope}
           ORDER BY ws.attempt_no LIMIT 60`
        : "SELECT id,attempt_no AS attemptNo FROM outbound_work_sessions WHERE order_id=? AND status='open' ORDER BY attempt_no LIMIT 60",
      [orderId],
    );
    take(openSessions.map(() => ({ kind: 'open_session' as const })));
  }
  return { blockers, total };
}

function businessSummary(blockers: OutboundSettleBlocker[], total: number): string {
  const parts: string[] = [];
  const active = blockers.filter((item) => item.kind === 'active_trip');
  for (const trip of active.slice(0, 3)) {
    const qty =
      trip.packages || trip.weightGrams
        ? `（已录 ${trip.packages ?? 0} 包 / ${tonnes(trip.weightGrams ?? 0)} 吨）`
        : '';
    parts.push(
      trip.status === 'weight_pending'
        ? `第 ${trip.tripNo} 趟待补重量${qty}，请先确认或取消该趟`
        : `第 ${trip.tripNo} 趟仍在装车${qty}，请先确认或取消该趟`,
    );
  }
  if (active.length > 3) parts.push(`另有 ${active.length - 3} 趟尚未处理`);
  const pending = blockers.filter((item) => item.kind === 'pending_item');
  if (pending.length) {
    const byTrip = new Map<number | undefined, number>();
    for (const item of pending) byTrip.set(item.tripNo, (byTrip.get(item.tripNo) ?? 0) + 1);
    for (const [tripNo, count] of [...byTrip.entries()].slice(0, 3))
      parts.push(`第 ${tripNo ?? '?'} 趟有 ${count} 条待归行，请先归行或撤回`);
    if (byTrip.size > 3) parts.push(`另有 ${pending.length} 条待归行未处理`);
  }
  const workItems = blockers.filter((item) => item.kind === 'work_item');
  if (workItems.length) parts.push(`有 ${workItems.length} 条未处理的装车记录，请先确认或撤回`);
  const sessions = blockers.filter((item) => item.kind === 'open_session');
  if (sessions.length) parts.push(`有 ${sessions.length} 个未结束的装车作业，请先完成本趟或撤回`);
  if (total > blockers.length) parts.push(`（共 ${total} 条未处理记录，仅列出前 ${blockers.length} 条）`);
  const text = `本单尚有未处理完的装车或趟次事项：${parts.join('；')}。请先处理后再结单。`;
  return text.length > 240 ? `${text.slice(0, 237)}…` : text;
}

export async function assertOutboundSettleAllowed(db: Database, orderId: string): Promise<void> {
  const { blockers, total } = await collectOutboundSettleBlockers(db, orderId);
  if (!blockers.length) return;
  throw new AppError('OUTBOUND_SETTLE_BLOCKED', businessSummary(blockers, total), 409, {
    blockers,
    total,
    truncated: total > blockers.length,
  });
}
