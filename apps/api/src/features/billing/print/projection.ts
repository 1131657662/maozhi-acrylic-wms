import type { Database } from '../../../db/mysql.ts';
import { AppError } from '../../../shared/errors.ts';
import { jsonOf } from '../guards.ts';
import { dateTimeText } from '../../print/display.ts';

export async function buildBillingStatementSnapshot(db: Database, invoiceId: string) {
  const invoice = await db.get('SELECT * FROM billing_invoices WHERE id=?', [invoiceId]);
  if (!invoice) throw new AppError('PRINT_BILLING_NOT_FOUND', '费用单据不存在', 404);
  const snap = await db.get('SELECT public_snapshot_json FROM billing_invoice_snapshots WHERE invoice_id=?', [invoiceId]);
  if (!snap) throw new AppError('PRINT_BILLING_NOT_FOUND', '费用单公开快照不存在', 404);
  const pub = (jsonOf(snap.public_snapshot_json) ?? {}) as Record<string, any>;
  if (pub.documentKind !== 'billing_invoice' || pub.publicVersion !== 'billing-public.v1')
    throw new AppError('PRINT_BILLING_SNAPSHOT_INVALID', '费用单公开快照版本不受支持，不能打印', 422);
  const header = {
    费用单号: String(pub.invoiceNo ?? invoice.invoice_no), 版本号: Number(pub.versionNo ?? invoice.version_no),
    版本状态: String(pub.versionStatusLabel ?? '—'), 存货方: String(pub.ownerName ?? ''),
    仓库范围: Array.isArray(pub.warehouseNames) ? pub.warehouseNames.join('、') : '—',
    计费月份范围: `${String(pub.fromMonth ?? '')} 至 ${String(pub.toMonth ?? '')}`,
    算法版本: String(pub.algorithmLabel ?? '—'), 精度: String(pub.precisionLabel ?? '—'),
    分合仓: String(pub.roundingScopeLabel ?? '—'), 可见分项合计: String(pub.displaySubtotal ?? '0.00'),
    最终舍入差额: String(pub.roundingAdjustment ?? '0.00'), 最终应收: String(pub.finalReceivable ?? '0.00'),
    原应收: pub.previousFinalReceivable ?? '—', 本次差额: pub.deltaAmount ?? '—', 更正原因: pub.correctionReason ?? '—',
    确认时间: pub.confirmedAt ? dateTimeText(String(pub.confirmedAt)) : '—',
  };
  const summary = (Array.isArray(pub.summary) ? pub.summary : []).map((row: any) => ({
    仓库名称: String(row.warehouseName ?? ''), 月份: String(row.month ?? ''), 费用分项: String(row.label ?? row.feeItem ?? ''),
    数量: String(row.quantity ?? ''), 单位: String(row.unit ?? ''), 单价: row.unitPrice == null ? '—' : String(row.unitPrice),
    金额: String(row.amount ?? '0.00'),
  }));
  const details: Array<Record<string, unknown>> = [];
  const d = pub.details ?? {};
  for (const row of Array.isArray(d.storageDetails) ? d.storageDetails : []) details.push({
    仓库名称: String(row.warehouseName ?? ''), 月份: String(row.month ?? ''), 业务日期: String(row.date ?? '—'),
    明细类型: '仓储吨天费', 项目: String(row.productName ?? ''), 单据编号: '—', 数量: String(row.billableTonDays ?? ''),
    单位: '吨天', 单价: row.unitPrice == null ? '—' : String(row.unitPrice), 金额: String(row.amount ?? '0.00'),
    说明: `期初 ${row.openingTonnes ?? '0.0000'} 吨，入库 ${row.inboundTonnes ?? '0.0000'} 吨，出库 ${row.outboundTonnes ?? '0.0000'} 吨，期末 ${row.closingTonnes ?? '0.0000'} 吨`,
  });
  for (const row of Array.isArray(d.handlingDetails) ? d.handlingDetails : []) details.push({
    仓库名称: String(row.warehouseName ?? ''), 月份: String(row.month ?? ''), 业务日期: String(row.date ?? '—'),
    明细类型: String(row.itemName ?? '装卸费'), 项目: String(row.productName ?? ''), 单据编号: String(row.documentNo ?? '—'),
    数量: String(row.tonnes ?? ''), 单位: '吨', 单价: row.unitPrice == null ? '—' : String(row.unitPrice),
    金额: String(row.amount ?? '0.00'), 说明: row.note ? String(row.note) : '—',
  });
  for (const row of Array.isArray(pub.summary) ? pub.summary.filter((x: any) => String(x.feeItem) === 'storage_package') : []) details.push({
    仓库名称: String(row.warehouseName ?? ''), 月份: String(row.month ?? ''), 业务日期: '—', 明细类型: '包库月租',
    项目: '包库月租', 单据编号: '—', 数量: String(row.quantity ?? ''), 单位: String(row.unit ?? '月'),
    单价: row.unitPrice == null ? '—' : String(row.unitPrice), 金额: String(row.amount ?? '0.00'), 说明: '随单收租',
  });
  const containerDetails = Array.isArray(pub.details?.containerDetails) ? pub.details.containerDetails : [];
  if (containerDetails.length) {
    for (const row of containerDetails) details.push({
      仓库名称: String(row.warehouseName ?? ''), 月份: String(row.month ?? ''), 业务日期: String(row.businessDate ?? '—'),
      明细类型: row.containerType === 'small' ? '装柜费（小柜）' : '装柜费（大柜）',
      项目: `柜号 ${String(row.businessContainerNo ?? row.normalizedContainerNo ?? '')}`, 单据编号: String(row.normalizedContainerNo ?? '—'),
      数量: String(row.quantity ?? '1.0000'), 单位: '柜', 单价: row.unitPrice == null ? '—' : String(row.unitPrice),
      金额: String(row.amount ?? '0.00'), 说明: `收费仓 ${String(row.warehouseName ?? '')}；参与仓 ${(Array.isArray(row.participatingWarehouseNames) ? row.participatingWarehouseNames : []).join('、')}`,
    });
  } else {
    for (const row of Array.isArray(pub.summary) ? pub.summary.filter((x: any) => String(x.feeItem) === 'container_fee') : []) details.push({
      仓库名称: String(row.warehouseName ?? ''), 月份: String(row.month ?? ''), 业务日期: '—', 明细类型: '装柜费',
      项目: '装柜费', 单据编号: '—', 数量: String(row.quantity ?? ''), 单位: String(row.unit ?? '柜'),
      单价: row.unitPrice == null ? '—' : String(row.unitPrice), 金额: String(row.amount ?? '0.00'), 说明: '按柜型单次计费',
    });
  }
  for (const row of (Array.isArray(pub.details?.surchargeDetails) ? pub.details.surchargeDetails : [])) details.push({
    仓库名称: String(row.warehouseName ?? ''), 月份: String(row.month ?? ''), 业务日期: String(row.occurredOn ?? '—'),
    明细类型: row.mode === 'quantity_price' ? '数量×单价附加费' : '直接金额附加费', 项目: String(row.name ?? ''),
    单据编号: '—', 数量: row.quantity == null ? '1' : String(row.quantity), 单位: row.unit == null ? '项' : String(row.unit),
    单价: row.unitPrice == null ? '—' : String(row.unitPrice), 金额: String(row.amount ?? '0.00'),
    说明: row.note ? String(row.note) : '—',
  });
  const extras = (Array.isArray(pub.extras) ? pub.extras : []).map((row: any) => ({
    原发生日: String(row.occurredOn ?? ''), 归属月: String(row.allocationMonth ?? ''), 名称: String(row.name ?? ''),
    对外说明: row.description ? String(row.description) : '—', 金额: String(row.amount ?? '0.00'),
  }));
  const whSubtotals = (Array.isArray(pub.warehouseSubtotals) ? pub.warehouseSubtotals : []).map((row: any) => ({
    仓库名称: String(row.warehouseName ?? ''), 小计金额: String(row.amount ?? '0.00'),
  }));
  return {
    itemType: 'billing_statement',
    targetLabel: `${String(pub.invoiceNo ?? invoice.invoice_no)} V${Number(pub.versionNo ?? invoice.version_no)}`,
    targetRef: { kind: 'billing_statement', invoiceId, invoiceNo: String(pub.invoiceNo ?? invoice.invoice_no),
      versionNo: Number(pub.versionNo ?? invoice.version_no), snapshotHash: String(invoice.snapshot_hash) },
    ownerScope: { mode: 'single' as const, owners: [{ code: String(invoice.owner_code), name: String(pub.ownerName ?? '') }] },
    datasets: [
      { dataset: 'WMS_PRINT_BILLING_HEADER', rows: [header] },
      { dataset: 'WMS_PRINT_BILLING_SUMMARY', rows: summary },
      { dataset: 'WMS_PRINT_BILLING_DETAIL', rows: details },
      { dataset: 'WMS_PRINT_BILLING_EXTRA', rows: extras },
      { dataset: 'WMS_PRINT_BILLING_WAREHOUSES', rows: whSubtotals },
    ],
    watermark: '',
  };
}
