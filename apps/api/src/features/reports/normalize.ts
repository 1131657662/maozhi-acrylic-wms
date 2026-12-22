import type { Row } from '../../db/mysql.ts';
import { decimalToGrams } from '../../db/weight.ts';
import { inventoryLayerLabel, statusText } from '@wms/contracts';
import type { LedgerEvent } from './types.ts';
import { objectJson, localIso, nullableInt, optionalGrams } from './source-values.ts';
export { objectJson, localIso } from './source-values.ts';

const labels = new Map<string, [LedgerEvent['family'], string]>([
  ['inbound', ['inbound', '历史入库']],
  ['outbound', ['outbound', '历史出库']],
  ['check', ['count', '历史盘点']],
  ['import', ['import', '历史导入']],
  ['inbound.confirm', ['inbound', '入库确认']],
  ['inbound.reverse', ['inbound', '入库撤销']],
  ['outbound.confirm', ['outbound', '出库确认']],
  ['outbound.reverse', ['outbound', '出库撤销']],
  ['stock.adjust', ['manual', '人工调整']],
  ['stock.correct', ['correction', '数量更正']],
  ['stocktake.post', ['count', '盘点回写']],
]);
function classification(
  type: string,
  row: Row,
): Pick<LedgerEvent, 'family' | 'reverse' | 'operationLabel' | 'directionLabel'> {
  if (type === 'stock.correct' && (row.correctionInboundId || row.correctionOutboundId)) {
    const inbound = row.correctionInboundId != null;
    return {
      family: inbound ? 'inbound' : 'outbound',
      reverse: false,
      operationLabel: inbound ? '入库更正' : '出库更正',
      directionLabel: inbound ? '入库' : '出库',
    };
  }
  const [family, operationLabel] = labels.get(type) ?? ['unknown', '未分类库存变动'];
  return {
    family,
    reverse: type.endsWith('.reverse'),
    operationLabel,
    directionLabel: family === 'inbound' ? '入库' : family === 'outbound' ? '出库' : '调整',
  };
}
function bucketKey(row: Row): { chainKey: string; batchId: string | null; productId: string | null } {
  const productId = row.productId == null ? '' : String(row.productId);
  const batchId = row.batchId == null ? '' : String(row.batchId);
  const grade = row.grade == null ? '' : String(row.grade);
  return {
    chainKey: `bucket:${productId}:${batchId}:${grade}:${String(row.pieceWeightGrams ?? '')}`,
    batchId: batchId || null,
    productId: productId || null,
  };
}
function quantities(row: Row, source: Record<string, unknown>, cls: ReturnType<typeof classification>) {
  const historical = row.source_id != null;
  if (row.inventoryLayer === 'bucket') {
    // 桶行：聚合列恒 0，真实增减只在件数/具体件重；前后值为该桶键的件数与折吨。
    const piecesDelta = Number(row.piecesDelta),
      weight = Number(row.pieceWeightGrams),
      bucketBefore = nullableInt(row.piecesBefore),
      bucketAfter = nullableInt(row.piecesAfter);
    return {
      packages: (cls.family === 'outbound' ? -1 : 1) * piecesDelta,
      weightGrams: (cls.family === 'outbound' ? -1 : 1) * piecesDelta * weight,
      correctionOffsetPackages: 0,
      correctionOffsetGrams: 0,
      deltaPackages: piecesDelta,
      deltaGrams: piecesDelta * weight,
      beforePackages: bucketBefore,
      afterPackages: bucketAfter,
      beforeGrams: bucketBefore === null ? null : bucketBefore * weight,
      afterGrams: bucketAfter === null ? null : bucketAfter * weight,
    };
  }
  const deltaPackages = Number(row.packages_delta),
    deltaGrams = decimalToGrams(row.tonnes_delta),
    correctionOffsetPackages = Number(row.correctionOffsetPackages ?? 0),
    correctionOffsetGrams = decimalToGrams(row.correctionOffsetTonnes ?? '0');
  return {
    packages: (cls.family === 'outbound' ? -1 : 1) * deltaPackages,
    weightGrams: (cls.family === 'outbound' ? -1 : 1) * deltaGrams,
    correctionOffsetPackages,
    correctionOffsetGrams,
    deltaPackages,
    deltaGrams,
    beforePackages: nullableInt(historical ? source.before_qty : row.packages_before),
    afterPackages: nullableInt(historical ? source.after_qty : row.packages_after),
    beforeGrams: optionalGrams(historical ? source.before_weight : row.tonnes_before),
    afterGrams: optionalGrams(historical ? source.after_weight : row.tonnes_after),
  };
}
function documentFields(
  row: Row,
  source: Record<string, unknown>,
  context: { cls: ReturnType<typeof classification>; postedAt: string | null },
) {
  const { cls, postedAt } = context;
  const document = objectJson(row.documentSource),
    historical = row.source_id != null;
  return {
    businessDate: String(row.documentBusinessDate ?? document.inbound_date ?? document.outbound_date ?? '') || null,
    createdAt: historical
      ? localIso(document.create_time)
      : row.documentCreated
        ? new Date(String(row.documentCreated).replace(' ', 'T') + 'Z').toISOString()
        : null,
    confirmedAt: historical ? localIso(document.audit_time) : postedAt,
    orderNo: String(row.orderNo ?? ''),
    documentId: row.documentId == null ? null : String(row.documentId),
    ownerName: String(row.ownerName ?? '历史未记录'),
    partner: String(document.customer_name ?? row.partner ?? document.owner_code ?? document.supplier_code ?? ''),
    partnerCode:
      String(row.documentPartyCode ?? document.customer_code ?? document.owner_code ?? document.supplier_code ?? '') ||
      null,
    vehicleNo: String(document.vehicle_no ?? row.vehicleNo ?? ''),
    containerNo: String(document.container_no ?? ''),
    billType: String(document.bill_type_code ?? ''),
    referenceNo: String(document.delivery_no ?? document.contract_no ?? ''),
    status: statusText(
      row.documentStatus == null ? null : String(row.documentStatus),
      cls.family === 'inbound' ? 'inbound' : 'outbound',
    ),
    actor: String(row.actor ?? source.create_by ?? row.documentActor ?? ''),
    reason: String(row.reason ?? source.remark ?? row.memo ?? ''),
  };
}
function identityFields(row: Row, source: Record<string, unknown>) {
  return {
    ownerCode: String(row.ownerCode ?? ''),
    warehouseCode: String(row.warehouseCode),
    warehouseName: String(source.warehouse_name ?? row.warehouseName ?? row.warehouseCode),
    productCode: String(row.productCode),
    productName: String(source.product_name ?? row.productName),
    productModel: String(source.product_model ?? row.productModel ?? ''),
    nameBasis: `${source.product_name ? '商品：当时名称' : '商品：当前名称'}；${source.warehouse_name ? '仓库：当时名称' : '仓库：当前名称'}`,
    operationId: row.operation_id == null ? null : String(row.operation_id),
    originalOperationId: row.originalOperationId == null ? null : String(row.originalOperationId),
    journalEffectiveDate: row.journalEffectiveDate == null ? null : String(row.journalEffectiveDate),
  };
}
export function normalizeEvent(row: Row): LedgerEvent {
  const source = objectJson(row.source_row_json),
    type = String(row.operation_type ?? row.source_business_type ?? ''),
    cls = classification(type, row);
  const postedAt = localIso(row.reportLocalTime);
  const localTime = postedAt
    ? String(row.reportLocalTime).slice(0, 19) +
      '.' +
      (String(row.reportLocalTime).split('.')[1] ?? '').padEnd(6, '0').slice(0, 6)
    : null;
  const layer = row.inventoryLayer === 'bucket' ? 'bucket' : 'aggregate';
  const key = layer === 'bucket' ? bucketKey(row) : { chainKey: 'aggregate', batchId: null, productId: null };
  return {
    ...cls,
    ...identityFields(row, source),
    ...quantities(row, source, cls),
    inventoryLayer: layer,
    inventoryLayerLabel: inventoryLayerLabel(layer),
    batchNo: row.batchNo == null || row.batchNo === '' ? null : String(row.batchNo),
    grade: row.grade == null ? null : String(row.grade),
    pieceWeightGrams: row.pieceWeightGrams == null ? null : Number(row.pieceWeightGrams),
    chainKey: key.chainKey,
    batchId: key.batchId,
    productId: key.productId,
    piecesDelta: row.piecesDelta == null ? null : Number(row.piecesDelta),
    piecesBefore: row.piecesBefore == null ? null : Number(row.piecesBefore),
    piecesAfter: row.piecesAfter == null ? null : Number(row.piecesAfter),
    ...documentFields(row, source, { cls, postedAt }),
    sequence: Number(row.id),
    id: String(row.id),
    localTime,
    historical: row.source_id != null,
    deleted: row.source_del_flag === 1,
    postedAt,
    operationType: type,
    timeStatus: row.source_id != null ? '时间未核实' : 'UTC → 上海时间',
    checkState: '待核对',
  };
}

export function analysisHistoricalEvents(rows: Row[]): LedgerEvent[] {
  const common = new Map<string, LedgerEvent>();
  return rows.map((row) => {
    const key = JSON.stringify([
      row.warehouseCode,
      row.productCode,
      row.reportLocalTime,
      row.source_business_type,
      row.source_del_flag,
    ]);
    let base = common.get(key);
    if (!base) {
      base = normalizeEvent({ ...row, source_id: 'historical', correctionOffsetTonnes: '0.0000' });
      common.set(key, base);
    }
    const values = { ...row, source_id: 'historical', correctionOffsetTonnes: '0.0000' };
    return {
      ...base,
      ...quantities(values, objectJson(row.source_row_json), base),
      id: String(row.id),
      sequence: Number(row.id),
    };
  });
}
