import type { Database } from '../../apps/api/src/db/mysql';
import { e2eDatabase } from './inventory-helpers';

/**
 * R1 E2E 共享库清理（t59）：只删除本测试自己创建的单据/商品/仓库链，绝不清其它测试或演示夹具。
 *
 * 背景：主套件共用一个临时测试库。R1 的 10,000 桶确认/更正用例会留下 2×10,000 stock_buckets、
 * 10,004 stock_journal、约 6.6MB 的 operation_log 大 JSON 与 3.3MB idempotent_commands.result_json，
 * 使后续工作台/出库/库存列表读数变慢、并让依赖精确计数的用例受其它测试数据影响。
 *
 * 使用方式（只用于 R1 新增用例）：
 *   test.afterEach(async () => { await cleanupTrackedR1Owned(); });
 *   test('...', async ({ page }) => {
 *     trackR1Owned();            // 标记本用例的自有数据范围
 *     ...
 *     r1Owned()?.product(id); r1Owned()?.warehouse(code);
 *     r1Owned()?.receipt(id); r1Owned()?.order(id);
 *   });
 *
 * 清理范围（仅按 owned ids/codes 精确匹配）：
 *  - 出库：发货/趟/计划变更/占用/工作清单/收货关联/更正（含逐桶）/库存流水/库存桶；
 *  - 入库：入库单行/车辆使用/更正/流水/库存桶；
 *  - 操作/幂等/审计按 owned 目标收集；最后删自有商品/批次/仓库；
 *  - 共享 fixtures（DEMO 商品/仓库、owner、会话、自动车辆、单据编号计数器）一律保留。
 * 失败或正常结束都会在 afterEach 调用；未调用 trackR1Owned() 的既有用例不做任何删除。
 */

export interface R1OwnedData {
  productIds: string[];
  warehouseCodes: string[];
  orderIds: string[];
  receiptIds: string[];
}

export interface R1OwnedTracker extends R1OwnedData {
  product(id: string): void;
  warehouse(code: string): void;
  order(id: string): void;
  receipt(id: string): void;
}

let activeTracker: R1OwnedTracker | null = null;

export function trackR1Owned(): R1OwnedTracker {
  const tracker: R1OwnedTracker = {
    productIds: [],
    warehouseCodes: [],
    orderIds: [],
    receiptIds: [],
    product(id) {
      if (id) this.productIds.push(id);
    },
    warehouse(code) {
      if (code) this.warehouseCodes.push(code);
    },
    order(id) {
      if (id) this.orderIds.push(id);
    },
    receipt(id) {
      if (id) this.receiptIds.push(id);
    },
  };
  activeTracker = tracker;
  return tracker;
}

/** 供 spec 内的创建 helper 自动登记当前用例（没有 trackR1Owned 的既有用例返回 null，不产生清理）。 */
export function r1Owned(): R1OwnedTracker | null {
  return activeTracker;
}

export async function cleanupTrackedR1Owned(): Promise<void> {
  const tracker = activeTracker;
  activeTracker = null;
  if (!tracker) return;
  const roots: R1OwnedData = {
    productIds: [...new Set(tracker.productIds)],
    warehouseCodes: [...new Set(tracker.warehouseCodes)],
    orderIds: [...new Set(tracker.orderIds)],
    receiptIds: [...new Set(tracker.receiptIds)],
  };
  if (!roots.productIds.length && !roots.warehouseCodes.length && !roots.orderIds.length && !roots.receiptIds.length) return;
  const db = e2eDatabase();
  try {
    await cleanupR1TestData(roots, db);
  } finally {
    await db.close();
  }
}

const marks = (items: readonly string[]) => items.map(() => '?').join(',');

async function values(db: Database, sql: string, params: string[]): Promise<string[]> {
  const rows = await db.all(sql, params);
  return rows.flatMap((row) => Object.values(row).filter((value) => value != null).map((value) => String(value)));
}

/**
 * FK-safe 地清理 owned 根：严格按依赖表→父表顺序 DELETE，不关 FOREIGN_KEY_CHECKS、不 TRUNCATE、不做全表删除。
 * 导出以便测试直接调用/单测；生产路径由 cleanupTrackedR1Owned() 调用。
 */
export async function cleanupR1TestData(roots: R1OwnedData, db: Database): Promise<void> {
  const P = [...new Set(roots.productIds)];
  const W = [...new Set(roots.warehouseCodes)];
  const O = [...new Set(roots.orderIds)];
  const R = [...new Set(roots.receiptIds)];
  const hasP = P.length > 0;
  const hasW = W.length > 0;
  const hasO = O.length > 0;
  const hasR = R.length > 0;
  if (!hasP && !hasW && !hasO && !hasR) return;

  // ---- 1) 收集 owned 关联键（只读；必须在删除前完成） ----
  const corrections = [
    ...(hasO ? await values(db, `SELECT id FROM document_corrections WHERE outbound_order_id IN (${marks(O)})`, O) : []),
    ...(hasR ? await values(db, `SELECT id FROM document_corrections WHERE inbound_receipt_id IN (${marks(R)})`, R) : []),
  ];
  const C = [...new Set(corrections)];
  const outboundLineIds = hasO
    ? await values(db, `SELECT id FROM outbound_lines WHERE order_id IN (${marks(O)})`, O)
    : [];
  const L = [...new Set(outboundLineIds)];
  const inboundLineIds = hasR ? await values(db, `SELECT id FROM inbound_lines WHERE receipt_id IN (${marks(R)})`, R) : [];
  const IL = [...new Set(inboundLineIds)];
  const tripIds = hasO ? await values(db, `SELECT id FROM outbound_trips WHERE order_id IN (${marks(O)})`, O) : [];
  const T = [...new Set(tripIds)];
  const shipmentIds = hasO ? await values(db, `SELECT id FROM outbound_shipments WHERE order_id IN (${marks(O)})`, O) : [];
  const S = [...new Set(shipmentIds)];
  const batchIds = hasP ? await values(db, `SELECT id FROM product_batches WHERE product_id IN (${marks(P)})`, P) : [];
  const BATCH = [...new Set(batchIds)];

  const opSet = new Set<string>();
  if (hasO) {
    for (const id of await values(db, `SELECT operation_id FROM outbound_shipments WHERE order_id IN (${marks(O)})`, O)) opSet.add(id);
    for (const id of await values(db, `SELECT operation_id FROM document_corrections WHERE outbound_order_id IN (${marks(O)})`, O)) opSet.add(id);
    for (const id of await values(db, `SELECT offset_operation_id FROM document_corrections WHERE outbound_order_id IN (${marks(O)}) AND offset_operation_id IS NOT NULL`, O)) opSet.add(id);
  }
  if (hasR) {
    for (const id of await values(db, `SELECT confirmation_operation_id FROM inbound_receipts WHERE id IN (${marks(R)}) AND confirmation_operation_id IS NOT NULL`, R)) opSet.add(id);
    for (const id of await values(db, `SELECT operation_id FROM document_corrections WHERE inbound_receipt_id IN (${marks(R)})`, R)) opSet.add(id);
    for (const id of await values(db, `SELECT offset_operation_id FROM document_corrections WHERE inbound_receipt_id IN (${marks(R)}) AND offset_operation_id IS NOT NULL`, R)) opSet.add(id);
  }
  if (C.length) {
    for (const id of await values(db, `SELECT operation_id FROM document_corrections WHERE id IN (${marks(C)})`, C)) opSet.add(id);
    for (const id of await values(db, `SELECT offset_operation_id FROM document_corrections WHERE id IN (${marks(C)}) AND offset_operation_id IS NOT NULL`, C)) opSet.add(id);
  }
  // 库存流水的 operation_id（含入库确认/冲销、出库确认/撤销、更正 stock.correct）。
  if (hasP || hasO || hasR) {
    const conds: string[] = [];
    const params: string[] = [];
    if (hasP) { conds.push(`product_id IN (${marks(P)})`, `product_code IN (${marks(P)})`); params.push(...P, ...P); }
    if (hasO) { conds.push(`order_id IN (${marks(O)})`); params.push(...O); }
    if (hasR) { conds.push(`inbound_receipt_id IN (${marks(R)})`); params.push(...R); }
    for (const id of await values(db, `SELECT DISTINCT operation_id FROM stock_journal WHERE (${conds.join(' OR ')}) AND operation_id IS NOT NULL`, params)) opSet.add(id);
  }
  const opTargets = [...O, ...R, ...C];
  if (opTargets.length) {
    for (const id of await values(db, `SELECT id FROM inventory_operations WHERE target_id IN (${marks(opTargets)})`, opTargets)) opSet.add(id);
  }
  // 撤销/作废产生的 document_closures 也引用原操作/补偿操作，必须先纳入待删操作再删 closure 行。
  if (hasO) {
    for (const id of await values(db, `SELECT original_operation_id FROM document_closures WHERE outbound_order_id IN (${marks(O)}) AND original_operation_id IS NOT NULL`, O)) opSet.add(id);
    for (const id of await values(db, `SELECT compensation_operation_id FROM document_closures WHERE outbound_order_id IN (${marks(O)}) AND compensation_operation_id IS NOT NULL`, O)) opSet.add(id);
  }
  if (hasR) {
    for (const id of await values(db, `SELECT original_operation_id FROM document_closures WHERE inbound_receipt_id IN (${marks(R)}) AND original_operation_id IS NOT NULL`, R)) opSet.add(id);
    for (const id of await values(db, `SELECT compensation_operation_id FROM document_closures WHERE inbound_receipt_id IN (${marks(R)}) AND compensation_operation_id IS NOT NULL`, R)) opSet.add(id);
  }
  const OPS = [...opSet];

  // 幂等命令结果里包含 owned 单据/商品/仓库/操作 id；精确 LIKE 匹配后按主键删除。
  const likeIds = [...new Set([...O, ...R, ...C, ...P, ...W, ...OPS])];
  const idempotentKeys = new Set<string>();
  for (const id of likeIds) {
    for (const key of await values(db, 'SELECT command_key FROM idempotent_commands WHERE result_json LIKE ?', [`%${id}%`])) idempotentKeys.add(key);
  }
  const logTargets = [...new Set([
    ...O, ...R, ...C, ...OPS, ...L, ...IL, ...T, ...S, ...BATCH,
    ...P.map((id) => `products:${id}`),
    ...W.map((code) => `warehouses:${code}`),
  ])];

  // ---- 2) 按 FK 依赖从叶子到根精确删除 ----
  if (hasP || hasO || hasR) {
    const conds: string[] = [];
    const params: string[] = [];
    if (hasP) { conds.push(`product_id IN (${marks(P)})`, `product_code IN (${marks(P)})`); params.push(...P, ...P); }
    if (hasO) { conds.push(`order_id IN (${marks(O)})`); params.push(...O); }
    if (hasR) { conds.push(`inbound_receipt_id IN (${marks(R)})`); params.push(...R); }
    await db.run(`DELETE FROM stock_journal WHERE ${conds.join(' OR ')}`, params);
  }
  if (hasP || hasW) {
    const conds: string[] = [];
    const params: string[] = [];
    if (hasP) { conds.push(`product_id IN (${marks(P)})`); params.push(...P); }
    if (hasW) { conds.push(`warehouse_code IN (${marks(W)})`); params.push(...W); }
    await db.run(`DELETE FROM stock_buckets WHERE ${conds.join(' OR ')}`, params);
    // 按包数和吨数登记库存（stock_aggregate 物理表；stock 是读兼容视图）。只清自有商品/自有仓库的行，
    // 保留共享 DEMO 商品/仓库的库存；否则混合层用例的聚合库存行会以 FK 阻止删除自有商品/仓库。
    const aggregateConds: string[] = [];
    const aggregateParams: string[] = [];
    if (hasP) {
      aggregateConds.push(`product_id IN (${marks(P)})`, `product_code IN (${marks(P)})`);
      aggregateParams.push(...P, ...P);
    }
    if (hasW) {
      aggregateConds.push(`warehouse_code IN (${marks(W)})`);
      aggregateParams.push(...W);
    }
    await db.run(`DELETE FROM stock_aggregate WHERE ${aggregateConds.join(' OR ')}`, aggregateParams);
  }
  // 撤销/作废关闭记录引用订单/入库单与库存操作；按 owned 订单/入库单精确删除（仅自有单据会挂 closure）。
  if (hasO || hasR) {
    const conds: string[] = [];
    const params: string[] = [];
    if (hasO) { conds.push(`outbound_order_id IN (${marks(O)})`); params.push(...O); }
    if (hasR) { conds.push(`inbound_receipt_id IN (${marks(R)})`); params.push(...R); }
    await db.run(`DELETE FROM document_closures WHERE ${conds.join(' OR ')}`, params);
  }
  if (hasO) {
    await db.run(
      `DELETE FROM document_correction_bucket_lines WHERE outbound_line_id IN (${marks(L.length ? L : [''])})
        OR shipment_line_id IN (SELECT id FROM outbound_shipment_lines WHERE order_line_id IN (${marks(L.length ? L : [''])}))`,
      [...(L.length ? L : ['']), ...(L.length ? L : [''])],
    );
    await db.run(`DELETE FROM outbound_line_closure_revisions WHERE order_id IN (${marks(O)})`, O);
    await db.run(`DELETE FROM outbound_line_closures WHERE order_id IN (${marks(O)})`, O);
  }
  if (C.length) {
    if (hasO) {
      await db.run(`DELETE FROM outbound_line_closure_revisions WHERE correction_id IN (${marks(C)})`, C);
    }
    await db.run(`DELETE FROM document_correction_bucket_lines WHERE correction_id IN (${marks(C)})`, C);
    await db.run(`DELETE FROM document_correction_lines WHERE correction_id IN (${marks(C)})`, C);
    // 同一单据多次更正时 previous_correction_id 自引用：先删高修订（子）再删低修订（父）。
    await db.run(`DELETE FROM document_corrections WHERE id IN (${marks(C)}) ORDER BY revision DESC`, C);
  }
  if (hasO) {
    await db.run(
      `DELETE FROM outbound_shipment_lines WHERE order_line_id IN (${marks(L.length ? L : [''])})
        OR shipment_id IN (SELECT id FROM outbound_shipments WHERE order_id IN (${marks(O)}))`,
      [...(L.length ? L : ['']), ...O],
    );
    await db.run(`DELETE FROM outbound_shipments WHERE order_id IN (${marks(O)})`, O);
    // 引用 outbound_trips 的从表（pending/work/scan/billing/shipment 已在上面删除）必须先于 trips 清理。
    await db.run(`DELETE FROM outbound_trip_date_corrections WHERE order_id IN (${marks(O)})`, O);
    await db.run(`DELETE FROM outbound_trip_vehicle_changes WHERE order_id IN (${marks(O)})`, O);
    await db.run(`DELETE FROM outbound_trip_lines WHERE order_id IN (${marks(O)})`, O);
    await db.run(`DELETE FROM outbound_pending_items WHERE order_id IN (${marks(O)})`, O);
    await db.run(`DELETE FROM outbound_work_events WHERE order_id IN (${marks(O)})`, O);
    await db.run(`DELETE FROM outbound_work_items WHERE order_id IN (${marks(O)})`, O);
    await db.run(`DELETE FROM outbound_work_sessions WHERE order_id IN (${marks(O)})`, O);
    await db.run(`DELETE FROM scan_fact_context WHERE fact_id IN (SELECT id FROM scan_facts WHERE plan_id IN (${marks(O)}))`, O);
    await db.run(`DELETE FROM scan_facts WHERE plan_id IN (${marks(O)})`, O);
    await db.run(`DELETE FROM scan_submissions WHERE plan_id IN (${marks(O)})`, O);
    await db.run(`DELETE FROM pda_handoff_records WHERE plan_id IN (${marks(O)})`, O);
    if (T.length) {
      await db.run(`DELETE FROM billing_fee_events WHERE source_trip_id IN (${marks(T)})`, T);
      await db.run(`DELETE FROM billing_container_charge_trips WHERE trip_id IN (${marks(T)})`, T);
    }
    await db.run(`DELETE FROM outbound_trips WHERE order_id IN (${marks(O)})`, O);
    // outbound_lines.added_change_id → outbound_plan_changes；先解除自有行的 FK，再删 plan_changes。
    await db.run(`UPDATE outbound_lines SET added_change_id=NULL WHERE order_id IN (${marks(O)})`, O);
    await db.run(`DELETE FROM outbound_plan_change_lines WHERE line_id IN (${marks(L.length ? L : [''])})
      OR change_id IN (SELECT id FROM outbound_plan_changes WHERE order_id IN (${marks(O)}))`, [...(L.length ? L : ['']), ...O]);
    await db.run(`DELETE FROM outbound_plan_changes WHERE order_id IN (${marks(O)})`, O);
    await db.run(`DELETE FROM outbound_plan_exposures WHERE plan_id IN (${marks(O)})`, O);
    await db.run(`DELETE FROM vehicle_document_uses WHERE document_id IN (${marks(O)})`, O);
    await db.run(`DELETE FROM outbound_lines WHERE order_id IN (${marks(O)})`, O);
    await db.run(`DELETE FROM outbound_orders WHERE id IN (${marks(O)})`, O);
  }
  if (hasR) {
    await db.run(`DELETE FROM inbound_vehicle_uses WHERE receipt_id IN (${marks(R)})`, R);
    await db.run(`DELETE FROM inbound_lines WHERE receipt_id IN (${marks(R)})`, R);
    await db.run(`DELETE FROM inbound_receipts WHERE id IN (${marks(R)})`, R);
  }
  if (OPS.length) await db.run(`DELETE FROM inventory_operations WHERE id IN (${marks(OPS)})`, OPS);
  if (logTargets.length) await db.run(`DELETE FROM operation_log WHERE target_id IN (${marks(logTargets)})`, logTargets);
  // 失败/未知操作尝试（如候选过期 409 的 outbound.confirm）按 owned 目标/批次/商品/仓库删除，仅自有对象。
  const attemptTargets = [...new Set([...O, ...R, ...C, ...L, ...IL, ...OPS, ...BATCH, ...P, ...W])];
  if (attemptTargets.length) {
    await db.run(`DELETE FROM operation_attempts WHERE target_id IN (${marks(attemptTargets)})`, attemptTargets);
  }
  if (idempotentKeys.size) {
    const keys = [...idempotentKeys];
    await db.run(`DELETE FROM idempotent_commands WHERE command_key IN (${marks(keys)})`, keys);
  }
  if (hasP) {
    await db.run(`DELETE FROM product_batches WHERE product_id IN (${marks(P)})`, P);
    await db.run(`DELETE FROM master_products WHERE id IN (${marks(P)}) OR code IN (${marks(P)})`, [...P, ...P]);
  }
  if (hasW) await db.run(`DELETE FROM master_warehouses WHERE code IN (${marks(W)})`, W);
}
