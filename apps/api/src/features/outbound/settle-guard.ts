import type { OutboundSettleBlocker } from '@wms/contracts';
import type { Database } from '../../db/mysql.ts';
import { p51Ready } from '../../db/schema-support.ts';
import { AppError } from '../../shared/errors.ts';

/**
 * R1-F05/F06 整单结单前置守卫（只读；可在事务内调用）：
 * 存在以下任一未处理对象时，更正导致的自动结单 / 完成发货 / 整单短关一律 409 OUTBOUND_SETTLE_BLOCKED，
 * 返回结构化 blockers 与业务中文提示；调用方在事务内抛错 → 整笔回滚零写入。
 * - 活动趟（loading / weight_pending），含逐行草稿（trip_draft）；
 * - 待归行 outbound_pending_items：pending（未归行）及仍无确认实发依据的 assigned（含活动趟/异常关联）；
 *   已归入正确正式行且该趟确认实发已覆盖该行的历史 assigned 只是已处理历史，不阻断（ER-03）；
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
    // R1-ER-03：按实际处理状态判定，而不是无条件排除所有 assigned 或所有结束趟：
    // 仅当 pending 记录为 assigned、归属本单且归入正确正式行（同单/同货主/同商品且未删除），
    // 并已在同一趟的确认发货中对该行留下 shipped 且正实发的确认依据时，才视为已处理历史（不阻断）。
    // 其余 pending/assigned（含活动趟、confirmed/cancelled 趟异常、归错行/无确认行/未装行）
    // 继续阻断并通过 pendingState/tripStatus/actionRequired 给出实际可执行指引。
    // R1-ER-03 repair-round-2：已处理历史必须在 SQL 层先排除再 ORDER/LIMIT；
    // 否则 ≥60 条合法 assigned 历史会占满 LIMIT，真实阻断项（如后续趟异常 pending/assigned）
    // 根本进不到 JS，导致结单守卫误放行。LIMIT 仅截断“真正阻断的 pending_item”。
    const pendingItems = await db.all(
      `SELECT * FROM (
         SELECT p.id,p.trip_id AS rawTripId,t.id AS tripId,t.trip_no AS tripNo,t.status AS rawTripStatus,
           t.order_id AS tripOrderId,p.product_name_snapshot AS productName,p.barcode,
           p.pieces AS packages,p.weight_grams AS weightGrams,p.status AS pendingState,p.created_at AS createdAt,
           CASE WHEN p.status='assigned'
                  AND t.id IS NOT NULL AND t.order_id=p.order_id AND t.status='confirmed'
                  AND l.id IS NOT NULL
                  AND EXISTS (
                    SELECT 1 FROM outbound_shipments sh
                    JOIN outbound_shipment_lines sl ON sl.shipment_id=sh.id
                    WHERE sh.trip_id=t.id AND sh.order_id=p.order_id
                      AND sl.order_line_id=p.assigned_line_id
                      AND sl.line_disposition='shipped'
                      AND (sl.packages>0 OR sl.weight_grams>0)
                  )
                THEN 1 ELSE 0 END AS confirmedEvidence
         FROM outbound_pending_items p
         LEFT JOIN outbound_trips t ON t.id=p.trip_id
         LEFT JOIN outbound_lines l ON l.id=p.assigned_line_id
           AND l.order_id=p.order_id AND l.source_del_flag=0
           AND l.product_code=p.product_code AND l.owner_code=p.owner_code
         WHERE p.order_id=? AND p.status IN ('pending','assigned')
       ) q
       WHERE q.confirmedEvidence=0
       ORDER BY COALESCE(q.tripNo,999999),q.createdAt,q.id LIMIT ${MAX_ROWS}`,
      [orderId],
    );
    take(
      pendingItems.map((row) => {
          const validTrip =
            row.tripId != null && row.tripOrderId != null && String(row.tripOrderId) === orderId;
          const rawTripStatus = validTrip ? String(row.rawTripStatus ?? '') : '';
          const tripStatus = ['loading', 'weight_pending', 'confirmed', 'cancelled'].includes(rawTripStatus)
            ? (rawTripStatus as 'loading' | 'weight_pending' | 'confirmed' | 'cancelled')
            : undefined;
          const pendingState = String(row.pendingState) === 'assigned' ? ('assigned' as const) : ('pending' as const);
          const activeTrip = tripStatus === 'loading' || tripStatus === 'weight_pending';
          const actionRequired = activeTrip
            ? pendingState === 'pending'
              ? ('assign_or_revoke' as const)
              : ('confirm_or_revoke' as const)
            : ('manual_review' as const);
          return {
            kind: 'pending_item' as const,
            ...(validTrip
              ? { tripId: String(row.tripId), ...(row.tripNo == null ? {} : { tripNo: Number(row.tripNo) }) }
              : {}),
            ...(tripStatus ? { tripStatus } : {}),
            productName: String(row.productName),
            barcode: row.barcode == null ? null : String(row.barcode),
            packages: Number(row.packages),
            weightGrams: Number(row.weightGrams),
            pendingState,
            actionRequired,
          };
      }),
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
    const activePending = pending.filter((item) => item.actionRequired === 'assign_or_revoke');
    const activeAssigned = pending.filter((item) => item.actionRequired === 'confirm_or_revoke');
    const manual = pending.filter((item) => item.actionRequired === 'manual_review');
    const countByTrip = (items: typeof pending) => {
      const byTrip = new Map<number | undefined, number>();
      for (const item of items) byTrip.set(item.tripNo, (byTrip.get(item.tripNo) ?? 0) + 1);
      return [...byTrip.entries()];
    };
    const pendingTrips = countByTrip(activePending);
    for (const [tripNo, count] of pendingTrips.slice(0, 2))
      parts.push(`第 ${tripNo ?? '?'} 趟有 ${count} 条待归行，请先改计划归行或撤回`);
    if (pendingTrips.length > 2) parts.push(`另有 ${pendingTrips.length - 2} 趟待归行未处理`);
    const assignedTrips = countByTrip(activeAssigned);
    for (const [tripNo, count] of assignedTrips.slice(0, 2))
      parts.push(`第 ${tripNo ?? '?'} 趟有 ${count} 条已归行记录尚未确认实发，请先确认本趟或撤回`);
    if (assignedTrips.length > 2) parts.push(`另有 ${assignedTrips.length - 2} 趟已归行记录未确认`);
    const manualGroups = new Map<string, { tripNo?: number; tripStatus?: string; count: number }>();
    for (const item of manual) {
      const key = `${item.tripNo ?? ''}:${item.tripStatus ?? ''}`;
      const current = manualGroups.get(key);
      if (current) current.count += 1;
      else manualGroups.set(key, { tripNo: item.tripNo, tripStatus: item.tripStatus, count: 1 });
    }
    for (const group of [...manualGroups.values()].slice(0, 2)) {
      if (group.tripNo == null)
        parts.push(`有 ${group.count} 条待归行记录无法关联有效趟次，请联系管理员核对处理`);
      else if (group.tripStatus === 'confirmed')
        parts.push(`第 ${group.tripNo} 趟已确认但仍有 ${group.count} 条待归行记录无法匹配本趟确认实发，请联系管理员核对处理`);
      else if (group.tripStatus === 'cancelled')
        parts.push(`第 ${group.tripNo} 趟已取消但仍有 ${group.count} 条待归行记录未清理，请联系管理员核对处理`);
      else
        parts.push(`第 ${group.tripNo} 趟的 ${group.count} 条待归行记录无法确定处理状态，请联系管理员核对处理`);
    }
    if (manualGroups.size > 2) parts.push(`另有 ${manualGroups.size - 2} 组异常待归行记录需管理员核对`);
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
