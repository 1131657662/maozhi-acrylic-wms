import {
  PRINT_BUTTONS,
  PRINT_TEXT,
  statementLineKindLabels,
  statementStatusLabels,
  type ReportTemplateExportInput,
  type StatementDetail,
  type ListField,
} from '@wms/contracts';
import type { Database } from '../../db/mysql.ts';
import { p52Ready } from '../../db/schema-support.ts';
import { AppError } from '../../shared/errors.ts';
import { getOrder } from '../outbound/repository.ts';
import { shipmentBasis } from '../corrections/shipment-basis.ts';
import { effectiveShipment } from '../corrections/effective.ts';
import { readStatementDetail } from '../statements/read.ts';
import { outboundTripBusinessDateSql } from '../inventory/effective-date.ts';
import { exportReader, type ExportPage } from '../web-exports/read.ts';
import { rowToken } from '../web-lists/query.ts';
import type { ExportCursor } from '../web-exports/keyset.ts';
import {
  dateOnly,
  dateTimeText,
  displayOf,
  inboundBillTypeLabels,
  inboundPostingLabels,
  kgOfGrams,
  loadDisplayAliases,
  measureModeLabels,
  outboundBillTypeLabels,
  outboundStatusLabels,
  textOrDash,
  tonnesNumber,
  tonnesOfGrams,
  tripStatusLabels,
  type DisplayAliases,
} from './display.ts';
import type { SnapshotDataset } from './snapshots.ts';

export interface BuiltSnapshot {
  itemType: string;
  targetLabel: string;
  targetRef: Record<string, unknown>;
  ownerScope: { mode: 'single' | 'multi' | 'all'; owners: Array<{ code: string; name: string }> };
  datasets: SnapshotDataset[];
  /** 基础水印（补打时由任务服务替换为补打水印）。 */
  watermark: string;
}

interface ProductInfo {
  id: string | null;
  name: string;
  model: string | null;
}

async function loadProducts(
  db: Database,
  aliases: DisplayAliases,
  codes: string[],
): Promise<Map<string, ProductInfo>> {
  const unique = [...new Set(codes.filter(Boolean))];
  const map = new Map<string, ProductInfo>();
  if (!unique.length) return map;
  const rows = await db.all(
    `SELECT code,id,name,model FROM master_products WHERE code IN (${unique.map(() => '?').join(',')})`,
    unique,
  );
  const byCode = new Map(rows.map((row) => [String(row.code), row]));
  for (const code of unique) {
    const row = byCode.get(code);
    const id = row?.id == null ? null : String(row.id);
    const fallbackName = row?.name == null ? code : String(row.name);
    map.set(code, {
      id,
      name: displayOf(aliases, 'product', id ?? code, fallbackName),
      model: row?.model == null ? null : String(row.model),
    });
  }
  return map;
}

async function masterName(db: Database, table: 'master_warehouses' | 'master_customers', code: string): Promise<string | null> {
  if (!code) return null;
  if (table !== 'master_warehouses' && table !== 'master_customers') return null;
  const row = await db.get(`SELECT name FROM ${table} WHERE code=?`, [code]);
  return row?.name == null ? null : String(row.name);
}

async function displayWarehouse(db: Database, aliases: DisplayAliases, code: string, snapshot: unknown): Promise<string> {
  const text = snapshot == null || String(snapshot).trim() === '' ? null : String(snapshot);
  return displayOf(aliases, 'warehouse', code, text ?? (await masterName(db, 'master_warehouses', code)));
}

async function displayCustomer(
  db: Database,
  aliases: DisplayAliases,
  code: string | null | undefined,
  snapshot: unknown,
): Promise<string> {
  const text = snapshot == null || String(snapshot).trim() === '' ? null : String(snapshot);
  const fallback = (await masterName(db, 'master_customers', code ?? '')) ?? text;
  return displayOf(aliases, 'customer', code ?? '', fallback);
}

/** 入库单：冻结明细快照，只取已确认入库事实。 */
export async function buildInboundSnapshot(db: Database, id: string): Promise<BuiltSnapshot> {
  const receipt = await db.get(
    `SELECT r.id,r.receipt_no,r.owner_code,r.warehouse_code,r.memo,r.posting_state,r.bill_type,r.container_no,
       r.vehicle_no,r.delivery_no,r.business_date,r.owner_name_snapshot,r.warehouse_name_snapshot,
       o.name AS owner_name,w.name AS warehouse_name
     FROM inbound_receipts r
     LEFT JOIN master_owners o ON o.code=r.owner_code
     LEFT JOIN master_warehouses w ON w.code=r.warehouse_code
     WHERE r.id=? AND r.source_del_flag=0`,
    [id],
  );
  if (!receipt) throw new AppError('PRINT_DOCUMENT_NOT_FOUND', PRINT_TEXT.documentNotFound, 404);
  if (String(receipt.posting_state) !== 'confirmed')
    throw new AppError('PRINT_DOCUMENT_NOT_PRINTABLE', PRINT_TEXT.documentNotPrintable, 422);
  const ownerCode = String(receipt.owner_code);
  const aliases = await loadDisplayAliases(db, ownerCode);
  const ownerName = textOrDash(receipt.owner_name ?? receipt.owner_name_snapshot);
  const warehouseName = await displayWarehouse(db, aliases, String(receipt.warehouse_code), receipt.warehouse_name_snapshot ?? receipt.warehouse_name);
  const confirm = await db.get(
    "SELECT created_at FROM operation_log WHERE target_id=? AND action='inbound.confirm' ORDER BY id DESC LIMIT 1",
    [id],
  );
  const lines = await db.all(
    `SELECT l.id,l.product_code,l.product_id,l.batch_no_snapshot,l.grade,l.measure_mode,l.packages,l.weight_tonnes,
       l.memo,l.product_name_snapshot,l.product_model_snapshot,COALESCE(l.piece_weights_json,JSON_ARRAY()) AS piece_weights
     FROM inbound_lines l WHERE l.receipt_id=? AND l.source_del_flag=0 ORDER BY l.id`,
    [id],
  );
  const products = await loadProducts(db, aliases, lines.map((line) => String(line.product_code)));
  const header = {
    入库单号: String(receipt.receipt_no),
    单据类型: inboundBillTypeLabels[String(receipt.bill_type ?? '')] ?? textOrDash(receipt.bill_type),
    货主名称: ownerName,
    入库业务日期: dateOnly(receipt.business_date),
    仓库显示名称: warehouseName,
    车号: textOrDash(receipt.vehicle_no),
    入库柜号: textOrDash(receipt.container_no),
    来货单号: textOrDash(receipt.delivery_no),
    备注: textOrDash(receipt.memo),
    单据状态: inboundPostingLabels[String(receipt.posting_state ?? '')] ?? textOrDash(receipt.posting_state),
    确认时间: confirm?.created_at == null ? '—' : dateTimeText(confirm.created_at),
  };
  let totalPackages = 0;
  let totalPieces = 0;
  let totalGrams = 0;
  const lineRows = lines.map((line, index) => {
    const mode = String(line.measure_mode ?? 'package_tonne');
    const packages = Number(line.packages ?? 0);
    const grams = Math.round(tonnesNumber(line.weight_tonnes) * 1_000_000);
    const pieces = Array.isArray(line.piece_weights) ? line.piece_weights.length : 0;
    const isPiece = mode === 'piece_weight';
    totalPackages += isPiece ? 0 : packages;
    totalPieces += isPiece ? packages || pieces : 0;
    totalGrams += grams;
    const product = products.get(String(line.product_code));
    return {
      行号: index + 1,
      商品显示名称: product?.name ?? textOrDash(line.product_name_snapshot ?? line.product_code),
      规格型号: textOrDash(product?.model ?? line.product_model_snapshot),
      批号: textOrDash(line.batch_no_snapshot),
      等级: textOrDash(line.grade),
      计量方式: measureModeLabels[mode] ?? '—',
      实收包数: isPiece ? 0 : packages,
      实收件数: isPiece ? packages || pieces : 0,
      '实收重量（千克）': kgOfGrams(grams),
      '实收重量（吨）': tonnesOfGrams(grams),
      行备注: textOrDash(line.memo),
    };
  });
  const totals = {
    实收包数合计: totalPackages,
    实收件数合计: totalPieces,
    '实收重量（千克）合计': kgOfGrams(totalGrams),
    '实收重量（吨）合计': tonnesOfGrams(totalGrams),
  };
  const watermark =
    receipt.posting_state === 'reversed' ? '已撤销' : receipt.posting_state === 'voided' ? '已作废' : '';
  return {
    itemType: 'inbound',
    targetLabel: String(receipt.receipt_no),
    targetRef: { kind: 'inbound', id },
    ownerScope: { mode: 'single', owners: [{ code: ownerCode, name: ownerName }] },
    datasets: [
      { dataset: 'WMS_PRINT_INBOUND_HEADER', rows: [header] },
      { dataset: 'WMS_PRINT_INBOUND_LINES', rows: lineRows },
      { dataset: 'WMS_PRINT_INBOUND_TOTALS', rows: [totals] },
    ],
    watermark,
  };
}

const printableOutboundStatuses = new Set(['confirmed', 'partially_shipped', 'short_closed']);
const pickableOutboundStatuses = new Set(['open', 'frozen', 'partially_shipped']);

export function assertOutboundOrderPrintable(status: string, task: boolean): void {
  const allowed = task ? pickableOutboundStatuses : printableOutboundStatuses;
  if (!allowed.has(status))
    throw new AppError('PRINT_DOCUMENT_NOT_PRINTABLE', PRINT_TEXT.documentNotPrintable, 422);
  if (status === 'frozen') throw new AppError('PRINT_DOCUMENT_NOT_PRINTABLE', PRINT_TEXT.documentNotPrintable, 422);
}

/** 纸单出库单（列表/详情/拣货任务）：计划量与已确认实发分列，不互相冒充。 */
export async function buildOutboundOrderSnapshot(
  db: Database,
  id: string,
  mode: 'print' | 'task',
): Promise<BuiltSnapshot> {
  const order = await getOrder(db, id);
  assertOutboundOrderPrintable(order.status, mode === 'task');
  const aliases = await loadDisplayAliases(db, String(order.ownerCode ?? ''));
  const warehouseName = await displayWarehouse(db, aliases, order.warehouseCode, order.warehouseName);
  const customerName = await displayCustomer(db, aliases, order.customerCode, order.customerName);
  const products = await loadProducts(
    db,
    aliases,
    order.lines.map((line) => line.productCode),
  );
  const header = {
    出库单号: order.orderNo,
    单据类型: outboundBillTypeLabels[String(order.billType ?? '')] ?? textOrDash(order.billType),
    货主名称: textOrDash(order.ownerName ?? order.ownerCode),
    收货方名称: customerName,
    仓库显示名称: warehouseName,
    车号: textOrDash(order.vehicleNo),
    计划柜号: textOrDash(order.containerNo),
    单据状态: outboundStatusLabels[order.status] ?? textOrDash(order.status),
    // R1 SR02/F10：订单级打印取有效业务日（有已确认趟取最新已确认趟统一有效日，否则单据级投影）= order.effectiveBusinessDate。
    // 原始业务日期保留在 outbound_orders.business_date 与 API businessDate 字段，不新增打印合同字段/不升数据合同版本。
    业务日期: dateOnly(order.effectiveBusinessDate ?? order.businessDate),
    备注: textOrDash(order.memo),
  };
  let plannedPackages = 0;
  let plannedGrams = 0;
  let actualPackages = 0;
  let actualGrams = 0;
  const lineRows = order.lines.map((line, index) => {
    const product = products.get(line.productCode);
    plannedPackages += line.plannedPackages;
    plannedGrams += line.plannedWeightGrams;
    actualPackages += line.actualPackages;
    actualGrams += line.actualWeightGrams;
    return {
      行号: index + 1,
      商品显示名称: product?.name ?? textOrDash(line.productName),
      规格型号: textOrDash(product?.model ?? line.productModel),
      批号: textOrDash(line.batchNo),
      等级: textOrDash(line.grade),
      计量方式: measureModeLabels[line.measureMode] ?? '—',
      计划包数: line.plannedPackages,
      '计划重量（吨）': tonnesOfGrams(line.plannedWeightGrams),
      已确认实发包数: line.actualPackages,
      '已确认实发重量（吨）': tonnesOfGrams(line.actualWeightGrams),
      合同号: textOrDash(line.contractNo),
      行备注: textOrDash(line.memo),
    };
  });
  const totals = {
    计划包数合计: plannedPackages,
    '计划重量（吨）合计': tonnesOfGrams(plannedGrams),
    已确认实发包数合计: actualPackages,
    '已确认实发重量（吨）合计': tonnesOfGrams(actualGrams),
  };
  const watermark =
    order.status === 'partially_shipped'
      ? '部分发货'
      : order.status === 'voided'
        ? '已作废'
        : order.status === 'cancelled'
          ? '已撤销'
          : '';
  return {
    itemType: mode === 'task' ? 'outbound_task' : 'outbound',
    targetLabel: order.orderNo,
    targetRef: { kind: 'outbound', id },
    ownerScope: {
      mode: 'single',
      owners: [{ code: String(order.ownerCode ?? ''), name: textOrDash(order.ownerName ?? order.ownerCode) }],
    },
    datasets: [
      { dataset: 'WMS_PRINT_OUTBOUND_ORDER_HEADER', rows: [header] },
      { dataset: 'WMS_PRINT_OUTBOUND_ORDER_LINES', rows: lineRows },
      { dataset: 'WMS_PRINT_OUTBOUND_ORDER_TOTALS', rows: [totals] },
    ],
    watermark,
  };
}

/** 本次送货单：明确选定且已确认趟次；只取该趟 Web 已确认有效实发。 */
export async function buildOutboundTripSnapshot(
  db: Database,
  orderId: string,
  tripId: string,
): Promise<BuiltSnapshot> {
  const order = await getOrder(db, orderId);
  const tripDatesReady = await p52Ready(db);
  const trip = await db.get(
    `SELECT t.id,t.order_id,t.trip_no,t.status,t.vehicle_no,t.container_no,t.business_date,t.closed_at,
       ${tripDatesReady ? `${outboundTripBusinessDateSql('t')} AS effective_business_date` : 't.business_date AS effective_business_date'}
     FROM outbound_trips t WHERE t.id=? AND t.order_id=?`,
    [tripId, orderId],
  );
  if (!trip) throw new AppError('PRINT_TRIP_MISMATCH', PRINT_TEXT.tripMismatch, 422);
  if (String(trip.status) !== 'confirmed')
    throw new AppError('PRINT_TRIP_NOT_CONFIRMED', PRINT_TEXT.tripNotConfirmed, 422);
  const shipment = await db.get(
    `SELECT id,operation_id,seq,vehicle_no,business_date,shipped_at FROM outbound_shipments WHERE trip_id=?`,
    [tripId],
  );
  if (!shipment) throw new AppError('PRINT_TRIP_NOT_CONFIRMED', PRINT_TEXT.tripNotConfirmed, 422);
  const aliases = await loadDisplayAliases(db, String(order.ownerCode ?? ''));
  const warehouseName = await displayWarehouse(db, aliases, order.warehouseCode, order.warehouseName);
  const customerName = await displayCustomer(db, aliases, order.customerCode, order.customerName);
  const rawLines = await db.all(
    `SELECT sl.id AS shipment_line_id,sl.line_disposition,sl.packages AS shipment_packages,sl.weight_grams AS shipment_grams,
       l.id AS order_line_id,l.product_code,l.product_id,l.batch_no_snapshot,l.grade,l.measure_mode,l.contract_no,l.memo,l.line_position
     FROM outbound_shipment_lines sl JOIN outbound_lines l ON l.id=sl.order_line_id
     WHERE sl.shipment_id=? ORDER BY l.line_position,l.id`,
    [String(shipment.id)],
  );
  const basis = await shipmentBasis(db, orderId);
  const basisByLine = new Map(basis.map((item) => [item.shipmentLineId, item]));
  const products = await loadProducts(
    db,
    aliases,
    rawLines.map((line) => String(line.product_code)),
  );
  let totalPackages = 0;
  let totalPieces = 0;
  let totalGrams = 0;
  const lineRows: Array<Record<string, unknown>> = [];
  for (let index = 0; index < rawLines.length; index += 1) {
    const line = rawLines[index]!;
    if (String(line.line_disposition ?? 'shipped') !== 'shipped') continue;
    const base = basisByLine.get(String(line.shipment_line_id));
    const effective = base
      ? effectiveShipment(base, order.corrections?.records ?? []).effective
      : { packages: Number(line.shipment_packages ?? 0), weightGrams: Number(line.shipment_grams ?? 0) };
    if (effective.packages <= 0 && effective.weightGrams <= 0) continue;
    const mode = String(line.measure_mode ?? 'package_tonne');
    const isPiece = mode === 'piece_weight';
    totalPackages += isPiece ? 0 : effective.packages;
    totalPieces += isPiece ? effective.packages : 0;
    totalGrams += effective.weightGrams;
    const product = products.get(String(line.product_code));
    lineRows.push({
      行号: lineRows.length + 1,
      商品显示名称: product?.name ?? textOrDash(line.product_code),
      规格型号: textOrDash(product?.model),
      批号: textOrDash(line.batch_no_snapshot),
      等级: textOrDash(line.grade),
      实发包数: isPiece ? 0 : effective.packages,
      实发件数: isPiece ? effective.packages : 0,
      '实发重量（千克）': kgOfGrams(effective.weightGrams),
      '实发重量（吨）': tonnesOfGrams(effective.weightGrams),
      合同号: textOrDash(line.contract_no),
      行备注: textOrDash(line.memo),
    });
  }
  const header = {
    出库单号: order.orderNo,
    货主名称: textOrDash(order.ownerName ?? order.ownerCode),
    收货方名称: customerName,
    客户联系人: textOrDash(order.shipToName),
    联系电话: textOrDash(order.shipToPhone),
    收货地址: textOrDash(order.shipToAddress),
    仓库显示名称: warehouseName,
    趟次序号: Number(trip.trip_no),
    // R1 SR02/F10：新生成趟单取该趟统一有效业务日；历史打印任务/月单重印仍读各自冻结快照，不重算/不覆盖。
    本次业务日期: dateOnly(trip.effective_business_date ?? trip.business_date),
    车号: textOrDash(trip.vehicle_no ?? shipment.vehicle_no),
    本趟柜号: textOrDash(trip.container_no),
    趟次状态: tripStatusLabels[String(trip.status)] ?? textOrDash(trip.status),
  };
  // 件重汇总：只取本趟装车扣减的桶流水（不含件级码）。
  const pieces = await piecesSummary(db, String(shipment.operation_id), aliases);
  const totals = {
    实发包数合计: totalPackages,
    实发件数合计: totalPieces,
    '实发重量（千克）合计': kgOfGrams(totalGrams),
    '实发重量（吨）合计': tonnesOfGrams(totalGrams),
  };
  const watermark = order.status === 'voided' ? '已作废' : order.status === 'cancelled' ? '已撤销' : '';
  return {
    itemType: 'outbound_trip',
    targetLabel: `${order.orderNo} 第${Number(trip.trip_no)}趟`,
    targetRef: { kind: 'outbound_trip', id: orderId, tripId },
    ownerScope: {
      mode: 'single',
      owners: [{ code: String(order.ownerCode ?? ''), name: textOrDash(order.ownerName ?? order.ownerCode) }],
    },
    datasets: [
      { dataset: 'WMS_PRINT_OUTBOUND_TRIP_HEADER', rows: [header] },
      { dataset: 'WMS_PRINT_OUTBOUND_TRIP_LINES', rows: lineRows },
      { dataset: 'WMS_PRINT_OUTBOUND_PIECES', rows: pieces },
      { dataset: 'WMS_PRINT_OUTBOUND_TRIP_TOTALS', rows: [totals] },
    ],
    watermark,
  };
}

async function piecesSummary(
  db: Database,
  operationId: string,
  aliases: DisplayAliases,
): Promise<Array<Record<string, unknown>>> {
  const layersReady = await db.get("SHOW COLUMNS FROM stock_journal LIKE 'inventory_layer'");
  if (!layersReady || !/^[a-z0-9-]+$/i.test(operationId)) return [];
  const rows = await db.all(
    `SELECT j.source_line_id,j.batch_id,j.grade,j.piece_weight_grams,SUM(-j.pieces_delta) AS pieces,
       pb.batch_no,l.product_code
     FROM stock_journal j
     LEFT JOIN product_batches pb ON pb.id=j.batch_id
     LEFT JOIN outbound_lines l ON l.id=j.source_line_id
     WHERE j.operation_id=? AND j.inventory_layer='bucket' AND j.source_del_flag=0
     GROUP BY j.source_line_id,j.batch_id,j.grade,j.piece_weight_grams,pb.batch_no,l.product_code
     HAVING SUM(-j.pieces_delta)>0 ORDER BY l.product_code,pb.batch_no,j.grade,j.piece_weight_grams`,
    [operationId],
  );
  const products = await loadProducts(
    db,
    aliases,
    rows.map((row) => String(row.product_code ?? '')),
  );
  return rows.map((row) => {
    const piecesCount = Number(row.pieces ?? 0);
    const unitGrams = Number(row.piece_weight_grams ?? 0);
    const product = products.get(String(row.product_code ?? ''));
    return {
      商品显示名称: product?.name ?? textOrDash(row.product_code),
      规格型号: textOrDash(product?.model),
      批号: textOrDash(row.batch_no),
      等级: textOrDash(row.grade),
      '单件重量（千克）': kgOfGrams(unitGrams),
      件数: piecesCount,
      '汇总重量（千克）': kgOfGrams(piecesCount * unitGrams),
      '汇总重量（吨）': tonnesOfGrams(piecesCount * unitGrams),
    };
  });
}

/** 货主月单：只读指定版本落库快照，不联当前主数据、不重算、不套用当前别名。 */
export async function buildStatementSnapshot(db: Database, statementId: string): Promise<BuiltSnapshot> {
  const detail: StatementDetail = await readStatementDetail(db, statementId);
  const header = {
    月单号: detail.statementNo,
    货主名称: detail.ownerName,
    业务月份: detail.period,
    版本号: detail.version,
    版本状态: statementStatusLabels[detail.status] ?? textOrDash(detail.status),
    入库包数合计: detail.totals.inbound.packages,
    '入库重量（吨）合计': tonnesOfGrams(detail.totals.inbound.weightGrams),
    出库包数合计: detail.totals.outbound.packages,
    '出库重量（吨）合计': tonnesOfGrams(detail.totals.outbound.weightGrams),
    更正原因: textOrDash(detail.reason),
    生成时间: dateTimeText(detail.generatedAt),
    生成人: detail.generatedByName,
  };
  const lines = detail.lines.map((line) => ({
    业务日期: line.businessDate,
    方向: line.direction === 'inbound' ? '入库' : '出库',
    来源单号: line.sourceNo,
    趟次序号: line.tripNo == null ? '—' : line.tripNo,
    车号: textOrDash(line.vehicleNo),
    仓库显示名称: line.warehouseName,
    收货方名称: textOrDash(line.customerName),
    商品显示名称: line.productName,
    规格型号: textOrDash(line.productModel),
    批号: textOrDash(line.batchNo),
    等级: textOrDash(line.grade),
    包数: line.packages,
    吨数: tonnesOfGrams(line.weightGrams),
    '事实/更正类型': line.lineKind === 'correction' ? '更正' : '事实',
    更正原因: textOrDash(line.reason),
  }));
  const changes = detail.changes.map((change) => ({
    差额序号: change.changeNo,
    差额类型: change.changeKind === 'added' ? '新增' : change.changeKind === 'removed' ? '删除' : '变更',
    方向: change.direction === 'inbound' ? '入库' : '出库',
    来源单号: change.sourceNo,
    车号: '—',
    业务日期: change.businessDate,
    变更前包数: change.packagesBefore,
    变更前吨数: tonnesOfGrams(change.weightGramsBefore),
    变更后包数: change.packagesAfter,
    变更后吨数: tonnesOfGrams(change.weightGramsAfter),
    差额包数: change.packagesDelta,
    差额吨数: tonnesOfGrams(change.weightGramsDelta),
    更正原因: change.reason,
  }));
  return {
    itemType: 'statement',
    targetLabel: `${detail.statementNo} V${detail.version}`,
    targetRef: { kind: 'statement', id: statementId, version: detail.version },
    ownerScope: { mode: 'single', owners: [{ code: detail.ownerCode, name: detail.ownerName }] },
    datasets: [
      { dataset: 'WMS_PRINT_STATEMENT_HEADER', rows: [header] },
      { dataset: 'WMS_PRINT_STATEMENT_LINES', rows: lines },
      { dataset: 'WMS_PRINT_STATEMENT_CHANGES', rows: changes },
    ],
    watermark: '',
  };
}

const reportKindByButton: Record<string, string> = {
  'reports.details.template-export': 'report-details',
  'reports.stock-summary.template-export': 'report-stock-summary',
  'reports.stock-ledger.template-export': 'stock-journal',
  'reports.aging.template-export': 'report-aging',
  'reports.turnover.template-export': 'report-turnover',
  'reports.count-variance.template-export': 'report-count-variance',
};

export const stockJournalPrintFields: ListField[] = [
  { key: 'createdAt', label: '入账时间', width: 24, type: 'date' },
  { key: 'typeLabel', label: '类型', width: 14, type: 'text' },
  { key: 'directionLabel', label: '方向', width: 10, type: 'text' },
  { key: 'ownerName', label: '货主', width: 20, type: 'text' },
  { key: 'warehouseName', label: '仓库', width: 20, type: 'text' },
  { key: 'productName', label: '商品名称', width: 36, type: 'text' },
  { key: 'batchNo', label: '批号', width: 18, type: 'text' },
  { key: 'grade', label: '等级', width: 14, type: 'text' },
  { key: 'sourceNo', label: '单据号', width: 24, type: 'text' },
  { key: 'packagesDelta', label: '变化包数', width: 14, type: 'integer' },
  { key: 'gramsDelta', label: '变化重量（吨）', width: 18, type: 'tonnes' },
  { key: 'beforePackages', label: '变动前包数', width: 14, type: 'integer' },
  { key: 'beforeGrams', label: '变动前重量（吨）', width: 18, type: 'tonnes' },
  { key: 'afterPackages', label: '变动后包数', width: 14, type: 'integer' },
  { key: 'afterGrams', label: '变动后重量（吨）', width: 18, type: 'tonnes' },
  { key: 'reason', label: '原因', width: 24, type: 'text' },
];

interface ColumnSpec {
  key: string;
  name: string;
  type: 'text' | 'integer' | 'tonnes' | 'date';
  dateTime?: boolean;
}
const reportColumns: Record<string, ColumnSpec[]> = {
  'report-details': [
    { key: 'postedAt', name: '入账时间（上海）', type: 'date', dateTime: true },
    { key: 'directionLabel', name: '方向', type: 'text' },
    { key: 'orderNo', name: '原单号', type: 'text' },
    { key: 'operationLabel', name: '类型', type: 'text' },
    { key: 'warehouseName', name: '仓库', type: 'text' },
    { key: 'ownerName', name: '货主', type: 'text' },
    { key: 'productName', name: '商品名称', type: 'text' },
    { key: 'packages', name: '业务包数', type: 'integer' },
    { key: 'weightGrams', name: '业务重量（吨）', type: 'tonnes' },
    { key: 'businessDate', name: '业务日期', type: 'date' },
    { key: 'batchNo', name: '批号', type: 'text' },
    { key: 'grade', name: '等级', type: 'text' },
  ],
  'report-stock-summary': [
    { key: 'period', name: '入账月份', type: 'text' },
    { key: 'ownerName', name: '货主', type: 'text' },
    { key: 'warehouseName', name: '仓库', type: 'text' },
    { key: 'productName', name: '商品名称', type: 'text' },
    { key: 'openingPackages', name: '期初（包）', type: 'integer' },
    { key: 'openingGrams', name: '期初（吨）', type: 'tonnes' },
    { key: 'inboundPackages', name: '入库（包）', type: 'integer' },
    { key: 'inboundGrams', name: '入库（吨）', type: 'tonnes' },
    { key: 'outboundPackages', name: '出库（包）', type: 'integer' },
    { key: 'outboundGrams', name: '出库（吨）', type: 'tonnes' },
    { key: 'closingPackages', name: '期末（包）', type: 'integer' },
    { key: 'closingGrams', name: '期末（吨）', type: 'tonnes' },
    { key: 'differencePackages', name: '差额（包）', type: 'integer' },
    { key: 'differenceGrams', name: '差额（吨）', type: 'tonnes' },
  ],
  'stock-journal': [
    { key: 'createdAt', name: '入账时间', type: 'date', dateTime: true },
    { key: 'typeLabel', name: '类型', type: 'text' },
    { key: 'directionLabel', name: '方向', type: 'text' },
    { key: 'ownerName', name: '货主', type: 'text' },
    { key: 'warehouseName', name: '仓库', type: 'text' },
    { key: 'productName', name: '商品名称', type: 'text' },
    { key: 'batchNo', name: '批号', type: 'text' },
    { key: 'grade', name: '等级', type: 'text' },
    { key: 'sourceNo', name: '单据号', type: 'text' },
    { key: 'packagesDelta', name: '变化包数', type: 'integer' },
    { key: 'gramsDelta', name: '变化重量（吨）', type: 'tonnes' },
    { key: 'beforePackages', name: '变动前包数', type: 'integer' },
    { key: 'beforeGrams', name: '变动前重量（吨）', type: 'tonnes' },
    { key: 'afterPackages', name: '变动后包数', type: 'integer' },
    { key: 'afterGrams', name: '变动后重量（吨）', type: 'tonnes' },
    { key: 'reason', name: '原因', type: 'text' },
  ],
  'report-aging': [
    { key: 'warehouseName', name: '仓库', type: 'text' },
    { key: 'productName', name: '商品名称', type: 'text' },
    { key: 'productModel', name: '规格', type: 'text' },
    { key: 'cutoffDay', name: '截止日', type: 'date' },
    { key: 'closingPackages', name: '账面包数', type: 'integer' },
    { key: 'age0To30Grams', name: '0–30 天（吨）', type: 'tonnes' },
    { key: 'age31To90Grams', name: '31–90 天（吨）', type: 'tonnes' },
    { key: 'age91To180Grams', name: '91–180 天（吨）', type: 'tonnes' },
    { key: 'age181To365Grams', name: '181–365 天（吨）', type: 'tonnes' },
    { key: 'ageOver365Grams', name: '>365 天（吨）', type: 'tonnes' },
    { key: 'unagedGrams', name: '无法归龄（吨）', type: 'tonnes' },
    { key: 'closingGrams', name: '截止库存（吨）', type: 'tonnes' },
  ],
  'report-turnover': [
    { key: 'warehouseName', name: '仓库', type: 'text' },
    { key: 'productName', name: '商品名称', type: 'text' },
    { key: 'productModel', name: '规格', type: 'text' },
    { key: 'fromDay', name: '期间起日', type: 'date' },
    { key: 'toDay', name: '期间止日', type: 'date' },
    { key: 'days', name: '期间完整日数 D', type: 'integer' },
    { key: 'netOutboundGrams', name: '净出库（吨）', type: 'tonnes' },
    { key: 'dailyClosingGramsSum', name: 'Σ日终库存（吨·日）', type: 'tonnes' },
    { key: 'averageInventory', name: '分母 M（吨）', type: 'text' },
    { key: 'turns', name: '期间周转次数', type: 'text' },
    { key: 'turnoverDays', name: '周转天数', type: 'text' },
  ],
  'report-count-variance': [
    { key: 'countDate', name: '盘点日期', type: 'date' },
    { key: 'documentNo', name: '盘点单号', type: 'text' },
    { key: 'countKindLabel', name: '类型', type: 'text' },
    { key: 'warehouseName', name: '仓库', type: 'text' },
    { key: 'ownerName', name: '货主', type: 'text' },
    { key: 'productName', name: '商品名称', type: 'text' },
    { key: 'bookPackages', name: '账面（包）', type: 'integer' },
    { key: 'bookGrams', name: '账面（吨）', type: 'tonnes' },
    { key: 'actualPackages', name: '实盘（包）', type: 'integer' },
    { key: 'actualGrams', name: '实盘（吨）', type: 'tonnes' },
    { key: 'differencePackages', name: '差异（包）', type: 'integer' },
    { key: 'differenceGrams', name: '差异（吨）', type: 'tonnes' },
    { key: 'directionLabel', name: '差异原因', type: 'text' },
    { key: 'statusLabel', name: '状态', type: 'text' },
  ],
};

function formatReportCell(spec: ColumnSpec, row: Record<string, unknown>): unknown {
  const raw = row[spec.key];
  if (spec.type === 'text') return textOrDash(raw);
  if (spec.type === 'date') {
    if (raw == null || raw === '') return '—';
    return spec.dateTime ? dateTimeText(raw) : dateOnly(raw);
  }
  if (raw == null || raw === '') return null;
  const numeric = Number(raw);
  if (!Number.isFinite(numeric)) return null;
  if (spec.type === 'tonnes') return tonnesOfGrams(numeric);
  return numeric;
}

function assertReportView(kind: string, token: string, current: ExportPage): void {
  if (current.viewToken !== token)
    throw new AppError('PRINT_VIEW_CHANGED', PRINT_TEXT.reportViewChanged, 409);
  if (!kind) throw new AppError('PRINT_REPORT_SCOPE', PRINT_TEXT.reportScopeInvalid, 422);
}

/**
 * V-04：报表模板导出的别名按「每行所属货主」解析并冻结。
 * - 行自带 ownerCode 的报表（收发存汇总/库存流水/盘点差异）直接使用；
 * - 出入库明细行不含 ownerCode：用行 id 关联 stock_journal 的 owner_code；单货主筛选时回退到该货主；
 * - 库龄/周转率按仓库+商品聚合、行内无货主：仅当筛选恰好一个货主时套用该货主别名，多货主/全部时不猜测。
 */
interface ReportAliasView {
  rowOwner: Map<number, string>;
  aliases: Map<string, DisplayAliases>;
  productIds: Map<string, string>;
  rowOwners: Set<string>;
  requestedOwners: string[];
}

async function reportAliasView(
  db: Database,
  kind: string,
  rows: Array<Record<string, unknown>>,
  requestedOwners: string[],
): Promise<ReportAliasView> {
  const rowOwner = new Map<number, string>();
  const rowOwners = new Set<string>();
  const ownerCodes = new Set(requestedOwners);
  const detailRows: Array<{ index: number; id: string }> = [];
  rows.forEach((row, index) => {
    const direct = typeof row.ownerCode === 'string' && row.ownerCode ? row.ownerCode : '';
    if (direct) {
      rowOwner.set(index, direct);
      rowOwners.add(direct);
      ownerCodes.add(direct);
      return;
    }
    if (kind === 'report-details' && /^\d+$/.test(String(row.id ?? ''))) {
      detailRows.push({ index, id: String(row.id) });
      return;
    }
    if (requestedOwners.length === 1) {
      rowOwner.set(index, requestedOwners[0]!);
      rowOwners.add(requestedOwners[0]!);
    }
  });
  if (detailRows.length) {
    const byId = new Map<string, string>();
    for (let start = 0; start < detailRows.length; start += 500) {
      const chunk = detailRows.slice(start, start + 500);
      const found = await db.all(
        `SELECT id,owner_code FROM stock_journal WHERE id IN (${chunk.map(() => '?').join(',')})`,
        chunk.map((row) => row.id),
      );
      for (const row of found) byId.set(String(row.id), String(row.owner_code ?? ''));
    }
    for (const row of detailRows) {
      const owner = byId.get(row.id) || (requestedOwners.length === 1 ? requestedOwners[0]! : '');
      if (!owner) continue;
      rowOwner.set(row.index, owner);
      rowOwners.add(owner);
      ownerCodes.add(owner);
    }
  }
  const aliases = new Map<string, DisplayAliases>();
  for (const code of ownerCodes) {
    if (!code) continue;
    aliases.set(code, await loadDisplayAliases(db, code));
  }
  const productCodes = [
    ...new Set(
      rows
        .map((row) => (typeof row.productCode === 'string' ? row.productCode : ''))
        .filter((code): code is string => Boolean(code)),
    ),
  ];
  const productIds = new Map<string, string>();
  for (let start = 0; start < productCodes.length; start += 500) {
    const chunk = productCodes.slice(start, start + 500);
    const found = await db.all(
      `SELECT code,id FROM master_products WHERE code IN (${chunk.map(() => '?').join(',')})`,
      chunk,
    );
    for (const row of found) productIds.set(String(row.code), String(row.id));
  }
  return { rowOwner, aliases, productIds, rowOwners, requestedOwners };
}

function applyReportAliases(
  row: Record<string, unknown>,
  ownerCode: string | undefined,
  context: ReportAliasView,
): Record<string, unknown> {
  if (!ownerCode) return row;
  const aliases = context.aliases.get(ownerCode);
  if (!aliases) return row;
  const next = { ...row };
  const warehouseCode = typeof row.warehouseCode === 'string' ? row.warehouseCode : '';
  const productCode = typeof row.productCode === 'string' ? row.productCode : '';
  const productIdentity = context.productIds.get(productCode) ?? productCode;
  if (warehouseCode)
    next.warehouseName = displayOf(aliases, 'warehouse', warehouseCode, row.warehouseName as string | null | undefined);
  if (productCode || productIdentity)
    next.productName = displayOf(aliases, 'product', productIdentity, row.productName as string | null | undefined);
  return next;
}

/** 六个报表模板导出：按当前筛选/选中快照取数，遵守字段、排序与行数上限；跨货主多值范围。 */
export async function buildReportSnapshot(
  db: Database,
  input: ReportTemplateExportInput,
): Promise<BuiltSnapshot> {
  const button = PRINT_BUTTONS[input.buttonKey];
  const kind = button?.reportKind ?? reportKindByButton[input.buttonKey];
  if (!button || button.domain !== 'report' || !kind)
    throw new AppError('PRINT_TEMPLATE_MISMATCH', PRINT_TEXT.templateMismatch, 422);
  const read = exportReader(kind as never, input.query, input.viewToken);
  let current: ExportPage;
  try {
    current = await read(db);
  } catch (error) {
    if (error instanceof AppError && error.code === 'EXPORT_VIEW_CHANGED')
      throw new AppError('PRINT_VIEW_CHANGED', PRINT_TEXT.reportViewChanged, 409);
    throw error;
  }
  assertReportView(kind, input.viewToken, current);
  const selected = new Map(input.selected.map((item) => [item.id, item.token]));
  if (input.scope === 'selected' && selected.size === 0)
    throw new AppError('PRINT_REPORT_EMPTY', PRINT_TEXT.reportEmpty, 422);
  const rows: Array<Record<string, unknown>> = [];
  const take = (items: Array<Record<string, unknown>>) => {
    for (const row of items) {
      if (input.scope === 'selected') {
        const id = String(row.id);
        if (!selected.has(id)) continue;
        if (rowToken(row) !== selected.get(id))
          throw new AppError('PRINT_REPORT_SELECTION', PRINT_TEXT.reportSelectionInvalid, 409);
        selected.delete(id);
      }
      rows.push(row);
      if (rows.length > 100_000) throw new AppError('PRINT_REPORT_TOO_LARGE', PRINT_TEXT.reportTooLarge, 422);
    }
  };
  if (input.scope === 'page') take(current.items);
  else {
    let after: ExportCursor | undefined;
    let readCount = 0;
    const size = 1000;
    let guard = 0;
    while (readCount < current.total) {
      guard += 1;
      if (guard > 1000) throw new AppError('PRINT_REPORT_SCOPE', PRINT_TEXT.reportScopeInvalid, 422);
      let page: ExportPage;
      try {
        page = await read(db, { after, size, snapshot: current });
      } catch (error) {
        if (error instanceof AppError && error.code === 'EXPORT_VIEW_CHANGED')
          throw new AppError('PRINT_VIEW_CHANGED', PRINT_TEXT.reportViewChanged, 409);
        throw error;
      }
      if (!page.items.length || !page.nextCursor)
        throw new AppError('PRINT_VIEW_CHANGED', PRINT_TEXT.reportViewChanged, 409);
      after = page.nextCursor;
      readCount += page.items.length;
      take(page.items);
    }
    if (input.scope === 'selected' && selected.size)
      throw new AppError('PRINT_REPORT_SELECTION', PRINT_TEXT.reportSelectionInvalid, 409);
  }
  if (!rows.length) throw new AppError('PRINT_REPORT_EMPTY', PRINT_TEXT.reportEmpty, 422);
  if (rows.length > 100_000) throw new AppError('PRINT_REPORT_TOO_LARGE', PRINT_TEXT.reportTooLarge, 422);
  const columns = reportColumns[kind];
  if (!columns) throw new AppError('PRINT_REPORT_SCOPE', PRINT_TEXT.reportScopeInvalid, 422);
  const requestedOwners = (input.query.owner ?? '')
    .split(',')
    .map((code) => code.trim())
    .filter(Boolean);
  const aliasView = await reportAliasView(db, kind, rows, requestedOwners);
  const formatted = rows.map((row, index) =>
    Object.fromEntries(
      columns.map((col) => [
        col.name,
        formatReportCell(col, applyReportAliases(row, aliasView.rowOwner.get(index), aliasView)),
      ]),
    ),
  );
  const observedOwners = [...aliasView.rowOwners];
  const owners = [...new Set([...requestedOwners, ...observedOwners])];
  const ownerRows = owners.length
    ? await db.all(
        `SELECT code,name FROM master_owners WHERE code IN (${owners.map(() => '?').join(',')})`,
        owners,
      )
    : [];
  const nameByCode = new Map(ownerRows.map((row) => [String(row.code), String(row.name)]));
  const ownerScopeMode = requestedOwners.length ? 'multi' : 'all';
  const payload = {
    查询范围: input.scope === 'all' ? '全部筛选结果' : input.scope === 'page' ? '当前页' : '选中行',
    报表名称: button.label,
    导出时间: dateTimeText(new Date().toISOString()),
    行数: formatted.length,
    列: columns.map((col) => ({ 名称: col.name, 类型: col.type })),
    数据: formatted,
  };
  return {
    itemType: 'report',
    targetLabel: `${button.label} 导出模板`,
    targetRef: { kind: 'report', reportKind: kind, scope: input.scope, query: input.query, selected: input.selected },
    ownerScope: {
      mode: ownerScopeMode,
      owners: owners.map((code) => ({ code, name: nameByCode.get(code) ?? code })),
    },
    datasets: [{ dataset: 'WMS_PRINT_REPORT', rows: [payload] }],
    watermark: '',
  };
}

/** 补打公共打印信息数据集（每次新任务重新冻结；不改写原任务）。 */
export function publicPrintDataset(input: {
  now: number;
  operatorName: string;
  reprintNo: number;
  reprintReasonLabel: string | null;
  baseWatermark: string;
  options: { showOwnerName: boolean; showConsigneeName: boolean; copies: number };
}): SnapshotDataset {
  const watermark =
    input.reprintNo > 0
      ? `补打 · 第 ${input.reprintNo} 次${input.reprintReasonLabel ? ` · ${input.reprintReasonLabel}` : ''}`
      : input.baseWatermark || '—';
  return {
    dataset: 'WMS_PRINT_PUBLIC',
    rows: [
      {
        打印时间: dateTimeText(new Date(input.now).toISOString()),
        打印人显示名: input.operatorName,
        补打标记: input.reprintNo > 0 ? '是' : '否',
        补打次数: input.reprintNo,
        补打原因: input.reprintReasonLabel ?? '—',
        水印文案: watermark,
        显示货主名称: input.options.showOwnerName ? '是' : '否',
        显示收货方名称: input.options.showConsigneeName ? '是' : '否',
      },
    ],
  };
}

export { statementLineKindLabels };
export function reportFieldLabels(kind: string): string[] {
  return (reportColumns[kind] ?? []).map((col) => col.name);
}
