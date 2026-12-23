import { AppError } from '../../../shared/errors.ts';
import { addD, cmpD, formatD, mulD, parseDec, roundD, subD, zeroD, type Dec } from '../decimal.ts';
import { monthRange } from '../calendar.ts';
import { BILLING_EXCEL_KEY, BILLING_EXCEL_VERSION } from './template.ts';

const gap = (message: string): never => {
  throw new AppError('BILLING_EXCEL_TEMPLATE_GAP', `当前核对用 Excel 模板暂不能完整承载该账单明细：${message}`, 422);
};
function parse(value: unknown, label: string): Dec {
  if (value == null || typeof value !== 'string') gap(`${label} 缺少数值`);
  try { return parseDec(String(value)); } catch { return gap(`${label} 不是有效数字`); }
}
function exactScale(value: unknown, scale: number, label: string, signed = false): string {
  const d = parse(value, label);
  if (!signed && d.n < 0n) gap(`${label} 为负数`);
  const rounded = roundD(d, scale);
  if (cmpD(rounded, d) !== 0) gap(`${label} 超过 ${scale} 位小数，模板无法完整保留`);
  return formatD(rounded, scale);
}
function money2(value: unknown, label: string, signed = true): string { return exactScale(value, 2, label, signed); }
function price6(value: unknown, label: string): string { return exactScale(value, 6, label, true); }
function tonnes4(value: unknown, label: string, signed = false): string { return exactScale(value, 4, label, signed); }
function fixed(d: Dec, digits: number): string { return formatD(roundD(d, digits), digits); }
function sum(rows: Array<Record<string, unknown>>, key: string): Dec {
  return rows.reduce((total, row) => addD(total, parseDec(String(row[key] ?? '0'))), zeroD());
}
function safeText(value: unknown, max: number, fallback = '—'): string {
  let text = value == null ? '' : String(value);
  text = text.replace(/[\u0000-\u001f\u007f]/g, ' ').trim();
  if (!text) text = fallback;
  if (/^[=+@]/.test(text)) text = `'${text}`;
  return text.slice(0, max);
}
function shanghaiDate(iso: unknown): string {
  const date = iso ? new Date(String(iso)) : new Date();
  if (Number.isNaN(date.getTime())) return gap('确认时间无效');
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(date);
  return `${parts.find((p) => p.type === 'year')!.value}-${parts.find((p) => p.type === 'month')!.value}-${parts.find((p) => p.type === 'day')!.value}`;
}
function listOf(value: unknown): Array<Record<string, any>> {
  return Array.isArray(value) ? value.filter((item): item is Record<string, any> => Boolean(item) && typeof item === 'object') : [];
}
function byDate(a: Record<string, any>, b: Record<string, any>) { return String(a.date ?? '').localeCompare(String(b.date ?? '')); }

export function buildFrozenInvoiceV11(invoice: Record<string, any>, pub: Record<string, any>) {
  const details = (pub.details ?? {}) as Record<string, unknown>;
  const storageAll = listOf(details.storageDetails).sort(byDate);
  const handlingAll = listOf(details.handlingDetails).sort(byDate);
  const surchargeAll = listOf(details.surchargeDetails);
  const containerAll = listOf(details.containerDetails);
  const algorithm = String(invoice.algorithm) === 'model' ? 'model_day' : 'tonne_day';
  const warehouses = (Array.isArray(pub.warehouseNames) ? pub.warehouseNames : []).map(String);
  const months = monthRange(String(pub.fromMonth), String(pub.toMonth));
  const groups: Array<Record<string, unknown>> = [];
  let storageVisible = zeroD(), storageRaw = zeroD(), modelVisible = zeroD(), packageVisible = zeroD(), handlingVisible = zeroD(),
    handlingRaw = zeroD(), surchargeVisible = zeroD(), surchargeRaw = zeroD(), containerVisible = zeroD();
  for (const month of months) for (const warehouseName of warehouses) {
    const groupRows = storageAll.filter((row) => row.warehouseName === warehouseName && row.month === month);
    const storageRows: Array<Record<string, unknown>> = [];
    const modelRows: Array<Record<string, unknown>> = [];
    let groupStorageRaw = zeroD();
    if (algorithm === 'tonne_day') {
      for (const row of groupRows) {
        const ending = tonnes4(row.closingTonnes, '仓储吨天期末'); const decrease = tonnes4(row.outboundTonnes, '仓储吨天减少');
        const q = tonnes4(row.billableTonDays, '仓储吨天计租量'); const price = price6(row.unitPrice, '仓储吨天单价');
        const raw = mulD(parseDec(q), parseDec(price));
        const amount = fixed(raw, 2);
        if (amount !== money2(row.amount, '仓储吨天金额', false)) gap('仓储吨天逐日公式结果与已确认展示金额不一致');
        storageRows.push({ productName: safeText(row.productName, 120), date: String(row.date),
          documentNo: safeText(row.documentNo ?? pub.invoiceNo ?? '计费明细', 80), summary: '仓储吨天逐日计租',
          endingTonnes: ending, decreaseTonnes: decrease, chargeableTonnes: q, unitPrice: price,
          rawAmount: formatD(raw, 10), amount, note: safeText(row.note ?? '', 300, '') });
        groupStorageRaw = addD(groupStorageRaw, raw);
      }
    } else {
      for (const row of groupRows) {
        const q = tonnes4(row.billableTonDays, '型号仓租吨天'); const price = price6(row.unitPrice, '型号仓租单价');
        if (row.unitPrice == null) gap('型号仓租同日同型号存在多个单价，需在核对用 Excel 模板中拆分后才能导出');
        const amount = fixed(mulD(parseDec(q), parseDec(price)), 2);
        if (amount !== money2(row.amount, '型号仓租金额', false)) gap('型号仓租逐日公式结果与已确认金额不一致');
        modelRows.push({ modelName: safeText(row.productModel ?? row.productName, 120, '未分型号'), date: String(row.date),
          tonnes: q, unitPrice: price, amount, note: safeText(row.note ?? '', 300, '') });
      }
    }
    const storageSubtotal = fixed(groupStorageRaw, 2);
    const storage = { rows: storageRows, rawSubtotal: formatD(groupStorageRaw, 10), subtotal: storageSubtotal };
    const modelStorage = { rows: modelRows, subtotal: fixed(sum(modelRows, 'amount'), 2) };
    const packageRows: Array<Record<string, unknown>> = [];
    for (const row of listOf(pub.summary).filter((r) => r.warehouseName === warehouseName && r.month === month && r.feeItem === 'storage_package')) {
      const area = String(row.unit ?? '') === '平方米';
      const amount = money2(row.amount, '包库月租金额', false);
      const entry: Record<string, unknown> = { agreementLabel: '包库月租协议', mode: area ? 'area_unit_price' : 'fixed_monthly',
        basis: '随单包库月租', quantity: null, unit: null, unitPrice: null, amount, note: '' };
      if (area) {
        const q = tonnes4(row.quantity, '包库面积'); const p = price6(row.unitPrice, '包库面积单价');
        if (fixed(mulD(parseDec(q), parseDec(p)), 2) !== amount) gap('包库面积×月单价公式与已确认月租不一致');
        Object.assign(entry, { quantity: q, unit: safeText(row.unit, 24), unitPrice: p });
      }
      packageRows.push(entry);
    }
    const storagePackage = { rows: packageRows, subtotal: fixed(sum(packageRows, 'amount'), 2) };
    const handlingRows: Array<Record<string, unknown>> = [];
    let groupHandlingRaw = zeroD();
    for (const row of handlingAll.filter((r) => r.warehouseName === warehouseName && r.month === month)) {
      const tonnes = tonnes4(row.tonnes, '装卸吨数', true); const price = price6(row.unitPrice, '装卸单价');
      const product = mulD(parseDec(tonnes), parseDec(price));
      const raw = algorithm === 'model_day' ? roundD(product, 2) : product;
      const amount = fixed(raw, 2);
      if (amount !== money2(row.amount, '装卸金额', true)) gap('装卸逐行公式与已确认金额不一致');
      handlingRows.push({ modelName: algorithm === 'model_day' ? safeText(row.productModel ?? row.productName, 120, '未分型号') : null,
        productName: safeText(row.productName, 120), date: String(row.date), documentNo: safeText(row.documentNo, 80),
        itemName: safeText(row.itemName, 120), direction: row.direction === 'outbound' ? 'outbound' : 'inbound', tonnes,
        unitPrice: price, rawAmount: formatD(raw, 10), amount, note: safeText(row.note ?? '', 300, '') });
      groupHandlingRaw = addD(groupHandlingRaw, raw);
    }
    const handling = { rows: handlingRows, rawSubtotal: formatD(groupHandlingRaw, 10), subtotal: fixed(sum(handlingRows, 'amount'), 2) };
    const surchargeRows: Array<Record<string, unknown>> = [];
    let groupSurchargeRaw = zeroD();
    for (const row of surchargeAll.filter((r) => r.warehouseName === warehouseName && r.month === month)) {
      const mode = row.mode === 'quantity_price' ? 'quantity_price' : 'direct_amount';
      const amount = money2(row.amount, '附加费金额', true);
      const entry: Record<string, unknown> = { name: safeText(row.name, 120), mode, date: String(row.occurredOn),
        basis: safeText(row.basis, 240), quantity: null, unit: null, unitPrice: null, amount, note: safeText(row.note ?? '', 300, '') };
      let raw: Dec;
      if (mode === 'quantity_price') {
        const q = tonnes4(row.quantity, '附加费数量', true); const p = price6(row.unitPrice, '附加费单价');
        raw = mulD(parseDec(q), parseDec(p));
        if (fixed(raw, 2) !== amount) gap('数量×单价附加费公式与已确认金额不一致');
        Object.assign(entry, { quantity: q, unit: safeText(row.unit, 24), unitPrice: p });
      } else {
        raw = parseDec(amount);
      }
      Object.assign(entry, { rawAmount: formatD(raw, 10) });
      groupSurchargeRaw = addD(groupSurchargeRaw, raw);
      surchargeRows.push(entry);
    }
    const surcharge = { rows: surchargeRows, rawSubtotal: formatD(groupSurchargeRaw, 10), subtotal: fixed(sum(surchargeRows, 'amount'), 2) };
    const containerRows: Array<Record<string, unknown>> = [];
    for (const row of containerAll.filter((r) => r.warehouseName === warehouseName && r.month === month)) {
      const billedKey = String(row.normalizedContainerNo ?? '');
      // 计费规范化键保留业务内部空格语义；公式核对模板按 ISO 字母数字/连字符核对键输出，去掉空白并在 note 保留原始业务柜号。
      const normalized = billedKey.replace(/\s+/g, '');
      if (!/^[A-Z0-9][A-Z0-9-]{2,31}$/.test(normalized)) gap(`装柜费柜号“${billedKey}”格式不正确，无法用于核对`);
      const q = tonnes4(row.quantity, '装柜数量'); const p = price6(row.unitPrice, '装柜单价');
      const amount = money2(row.amount, '装柜金额', false);
      if (fixed(mulD(parseDec(q), parseDec(p)), 2) !== amount) gap('装柜费公式与已确认金额不一致');
      const participants = (Array.isArray(row.participatingWarehouseNames) ? row.participatingWarehouseNames : []).map((x: unknown) => safeText(x, 120));
      if (!participants.length || new Set(participants).size !== participants.length || !participants.includes(warehouseName)) gap('装柜费参与仓清单不合法');
      const businessNo = row.businessContainerNo == null ? billedKey : String(row.businessContainerNo);
      const noteText = `${safeText(row.note ?? '', 200, '')}${businessNo !== normalized ? `${row.note ? '；' : ''}业务柜号：${safeText(businessNo, 80)}` : ''}`;
      containerRows.push({ normalizedContainerNo: normalized, containerType: row.containerType === 'small' ? 'small' : 'large',
        businessDate: String(row.businessDate), quantity: q, unitPrice: p, amount, chargeWarehouseName: warehouseName,
        participatingWarehouseNames: participants, note: safeText(noteText, 300, '') });
    }
    const containerFee = { rows: containerRows, subtotal: fixed(sum(containerRows, 'amount'), 2) };
    const storageMode = packageRows.length ? 'package' : 'ton_day';
    groups.push({ month, warehouseName, storageMode, storage, modelStorage, storagePackage, handling, surcharge, containerFee });
    storageRaw = addD(storageRaw, groupStorageRaw);
    storageVisible = addD(storageVisible, addD(parseDec(storage.subtotal), parseDec(modelStorage.subtotal)));
    modelVisible = addD(modelVisible, parseDec(modelStorage.subtotal));
    packageVisible = addD(packageVisible, parseDec(storagePackage.subtotal));
    handlingRaw = addD(handlingRaw, groupHandlingRaw);
    handlingVisible = addD(handlingVisible, parseDec(handling.subtotal));
    surchargeRaw = addD(surchargeRaw, groupSurchargeRaw);
    surchargeVisible = addD(surchargeVisible, parseDec(surcharge.subtotal));
    containerVisible = addD(containerVisible, parseDec(containerFee.subtotal));
  }
  const rawTotal = addD(addD(storageRaw, modelVisible), addD(handlingRaw, addD(surchargeRaw, addD(packageVisible, containerVisible))));
  const pre = addD(addD(storageVisible, packageVisible), addD(handlingVisible, addD(surchargeVisible, containerVisible)));
  const preText = fixed(pre, 2);
  const displaySubtotal = money2(pub.displaySubtotal, '可见分项合计', true);
  if (preText !== displaySubtotal) gap('逐明细公式取整后的分项合计与原账单可见分项合计不一致，不能完整导出');
  const finalText = money2(pub.finalReceivable, '最终应收', true);
  const diffText = fixed(subD(parseDec(finalText), pre), 2);
  if (diffText !== money2(pub.roundingAdjustment, '最终舍入差额', true)) gap('模板舍入差额与原账单已确认差额不一致');
  const precision = Number(pub.precision);
  if (fixed(roundD(rawTotal, precision), 2) !== finalText) gap('模板高精度合计按货主精度舍入后与原账单最终应收不一致');
  const versionNo = Number(pub.versionNo ?? invoice.version_no);
  const versionKind = versionNo > 1 ? 'correction' : 'original';
  const frozen: Record<string, any> = {
    schemaVersion: 'billing-check-frozen-invoice@1.1.0',
    meta: {
      invoiceNo: String(pub.invoiceNo ?? invoice.invoice_no), versionLabel: `V${versionNo}`, versionKind,
      originalInvoiceNo: versionKind === 'correction' ? String(pub.invoiceNo ?? invoice.invoice_no) : null,
      correctionReason: versionKind === 'correction' ? safeText(pub.correctionReason ?? '更正', 300) : null,
      ownerName: safeText(pub.ownerName, 120), currency: 'CNY', periodFrom: String(pub.fromMonth), periodTo: String(pub.toMonth),
      issuedDate: shanghaiDate(pub.confirmedAt), roundingDigits: precision, storageAlgorithm: algorithm,
      templateKey: BILLING_EXCEL_KEY, templateVersion: BILLING_EXCEL_VERSION,
    },
    groups,
    invoiceTotals: {
      storageSubtotal: fixed(storageVisible, 2), storagePackageSubtotal: fixed(packageVisible, 2),
      handlingSubtotal: fixed(handlingVisible, 2), surchargeSubtotal: fixed(surchargeVisible, 2),
      containerFeeSubtotal: fixed(containerVisible, 2), preRoundingTotal: preText, finalReceivable: finalText,
      roundingDifference: diffText, rawTotal: formatD(rawTotal, 10),
    },
    snapshotSha256: '',
  };
  return frozen;
}
