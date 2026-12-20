import { FMT, LABELS, STYLE, TEMPLATE_VERSION } from './constants.mjs';
import { evaluateInvoice } from './evaluate-invoice.mjs';
import { toExcelNumber } from './fixed.mjs';
import { addMerge, addRow, createSheet, formulaCell, numberCell, textCell } from './plan-utils.mjs';
import { headerFooter, pageFor, periodLabel } from './sheet-frame.mjs';

function amountInput(value, style) {
  return { value: toExcelNumber(value, 2, '金额输入'), numFmt: FMT.MONEY, style, align: 'right' };
}

function rawInput(value, style) {
  return { value: toExcelNumber(value, 10, '原始高精度金额输入'), numFmt: FMT.RAW10, style, align: 'right' };
}

function addInvoiceMeta(sheet, meta) {
  addRow(sheet, 2, [
    textCell('A2', '费用单号', STYLE.META_LABEL), textCell('B2', meta.invoiceNo, STYLE.META_VALUE),
    textCell('C2', '费用单版本', STYLE.META_LABEL), textCell('D2', meta.versionLabel, STYLE.META_VALUE),
    textCell('E2', '版本性质', STYLE.META_LABEL), textCell('F2', LABELS.versionKind[meta.versionKind], STYLE.META_VALUE),
    textCell('G2', '币种', STYLE.META_LABEL), textCell('H2', meta.currency, STYLE.META_VALUE),
  ], 22);
  addRow(sheet, 3, [
    textCell('A3', '货主', STYLE.META_LABEL), textCell('B3', meta.ownerName, STYLE.META_VALUE),
    textCell('C3', '计费期间', STYLE.META_LABEL), textCell('D3', periodLabel(meta), STYLE.META_VALUE),
    textCell('E3', '最终应收精度（位）', STYLE.META_LABEL), { address: 'F3', value: meta.roundingDigits, style: STYLE.META_VALUE, align: 'right', numFmt: FMT.INTEGER },
    textCell('G3', '出单日期', STYLE.META_LABEL), textCell('H3', meta.issuedDate, STYLE.META_VALUE),
  ], 22);
  addRow(sheet, 4, [
    textCell('A4', '原费用单号', STYLE.META_LABEL), textCell('B4', meta.originalInvoiceNo ?? '—', STYLE.META_VALUE),
    textCell('C4', '更正/补收说明', STYLE.META_LABEL), textCell('D4', meta.correctionReason ?? '—', STYLE.META_VALUE, { wrap: true }),
  ], 28);
  addMerge(sheet, 'D4:H4', STYLE.META_VALUE);
}

function summaryRow(index, seq, label, basis, amount, mode, style) {
  return {
    index, height: 24, style,
    cells: [textCell(`A${index}`, String(seq), style, { align: 'center' }), textCell(`B${index}`, label, style), textCell(`C${index}`, basis, style), amount, textCell(`E${index}`, mode, style, { wrap: true })],
  };
}

function addSummaryTable(sheet, evaluation, totalsRow) {
  addRow(sheet, 6, ['序号', '费用类别', '口径 / 来源', '金额（元）', '核对说明'].map((label, i) => textCell(`${String.fromCharCode(65 + i)}6`, label, STYLE.HEADER, { align: 'center' })), 32);
  addMerge(sheet, 'E6:H6', STYLE.HEADER);
  const t = evaluation.invoiceTotals;
  const m = (role, source) => ({ role, sourcePath: source, groupIndex: null });
  const rows = [
    summaryRow(7, 1, '仓租合计（吨天/型号）', '引用分月分仓汇总（吨天与型号取所选算法）', formulaCell('D7', `ROUND(分月分仓汇总!D${totalsRow},2)`, t.storageSubtotal, FMT.MONEY, m('invoice.storage_total', 'invoiceTotals.storageSubtotal')), '跨 Sheet 公式', STYLE.DATA),
    summaryRow(8, 2, '包库月租合计', '引用分月分仓汇总（独立分类）', formulaCell('D8', `ROUND(分月分仓汇总!E${totalsRow},2)`, t.storagePackageSubtotal, FMT.MONEY, m('invoice.storage_package_total', 'invoiceTotals.storagePackageSubtotal')), '跨 Sheet 公式', STYLE.DATA),
    summaryRow(9, 3, '装卸合计', '引用分月分仓汇总（入/出库）', formulaCell('D9', `ROUND(分月分仓汇总!F${totalsRow},2)`, t.handlingSubtotal, FMT.MONEY, m('invoice.handling_total', 'invoiceTotals.handlingSubtotal')), '跨 Sheet 公式', STYLE.DATA),
    summaryRow(10, 4, '附加费合计', '引用分月分仓汇总（两种计量）', formulaCell('D10', `ROUND(分月分仓汇总!G${totalsRow},2)`, t.surchargeSubtotal, FMT.MONEY, m('invoice.surcharge_total', 'invoiceTotals.surchargeSubtotal')), '跨 Sheet 公式', STYLE.DATA),
    summaryRow(11, 5, '装柜费合计', '引用分月分仓汇总（收费仓归属）', formulaCell('D11', `ROUND(分月分仓汇总!H${totalsRow},2)`, t.containerFeeSubtotal, FMT.MONEY, m('invoice.container_fee_total', 'invoiceTotals.containerFeeSubtotal')), '跨 Sheet 公式', STYLE.DATA),
    summaryRow(12, 6, '分项合计（最终舍入前）', '上列五类费用合计', formulaCell('D12', 'ROUND(SUM(D7:D11),2)', t.preRoundingTotal, FMT.MONEY, m('invoice.pre_rounding_total', 'invoiceTotals.preRoundingTotal'), STYLE.SUBTOTAL), '公式小计', STYLE.SUBTOTAL),
    summaryRow(13, 7, '最终应收（冻结输入）', '计费服务最终结果，不由此表公式取整', { address: 'D13', ...amountInput(t.finalReceivable, STYLE.TOTAL), align: 'right' }, '冻结值（非公式）', STYLE.TOTAL),
    summaryRow(14, 8, '最终舍入差额', '最终应收 − 分项合计', formulaCell('D14', 'ROUND(D13-D12,2)', t.roundingDifference, FMT.MONEY, m('invoice.rounding_difference', 'invoiceTotals.roundingDifference'), STYLE.SUBTOTAL), '派生核对公式', STYLE.SUBTOTAL),
  ];
  rows.forEach((entry) => { addRow(sheet, entry.index, entry.cells, entry.height); addMerge(sheet, `E${entry.index}:H${entry.index}`, entry.style); });
  addRow(sheet, 15, [
    textCell('A15', '—', STYLE.DATA, { align: 'center' }), textCell('B15', '内部未舍入原始合计（仅核对）', STYLE.DATA), textCell('C15', '全部费项原始高精度金额合计，最终应收据此按精度取整', STYLE.DATA),
    { address: 'D15', ...rawInput(t.rawTotal, STYLE.SUBTOTAL), align: 'right' }, textCell('E15', '冻结输入（不对外分项）', STYLE.SUBTOTAL, { wrap: true }),
  ], 24);
  addMerge(sheet, 'E15:H15', STYLE.SUBTOTAL);
}

export function buildInvoiceSummary(frozen, evaluation, totalsRow) {
  const sheet = createSheet('费用汇总', [10, 28, 38, 22, 28, 15, 15, 15], pageFor('H18', null, null));
  sheet.views = { state: 'frozen', ySplit: 6, showGridLines: false }; sheet.headerFooter = headerFooter(frozen.meta);
  addRow(sheet, 1, [textCell('A1', `费用汇总（公式核对）｜${frozen.meta.ownerName}`, STYLE.TITLE, { align: 'left' })], 30);
  sheet.merges.push({ range: 'A1:H1', style: STYLE.TITLE });
  addInvoiceMeta(sheet, frozen.meta);
  addSummaryTable(sheet, evaluation, totalsRow);
  addRow(sheet, 17, [textCell('A17', '口径：最终应收=未舍入原始合计按货主精度 HALF_UP 一次取整；可见五类分项取2位，最终舍入差额=最终应收−可见分项合计。公式仅核对，不重定义业务金额。', STYLE.NOTE, { wrap: true })], 36);
  addRow(sheet, 18, [textCell('A18', `受控模板 billing-check-standard-monthly v${TEMPLATE_VERSION}；仅由公开快照白名单生成；内部备注不进入本文件。`, STYLE.NOTE, { wrap: true })], 24);
  addMerge(sheet, 'A17:H17', STYLE.NOTE); addMerge(sheet, 'A18:H18', STYLE.NOTE);
  return sheet;
}

export function buildMonthlySummary(frozen, evaluation, positions) {
  const sheet = createSheet('分月分仓汇总', [8, 14, 28, 20, 18, 18, 18, 18, 22], pageFor('A1:I1', '1:4', 'A:C'));
  sheet.headerFooter = headerFooter(frozen.meta);
  addRow(sheet, 1, [textCell('A1', `分月分仓汇总（公式核对）｜${frozen.meta.ownerName}`, STYLE.TITLE, { align: 'left' })], 30);
  sheet.merges.push({ range: 'A1:I1', style: STYLE.TITLE });
  addRow(sheet, 2, [
    textCell('A2', '货主', STYLE.META_LABEL), textCell('B2', frozen.meta.ownerName, STYLE.META_VALUE), textCell('C2', '费用单号', STYLE.META_LABEL),
    textCell('D2', frozen.meta.invoiceNo, STYLE.META_VALUE), textCell('E2', '版本', STYLE.META_LABEL), textCell('F2', frozen.meta.versionLabel, STYLE.META_VALUE),
    textCell('G2', LABELS.versionKind[frozen.meta.versionKind], STYLE.META_VALUE),
  ], 22);
  addRow(sheet, 3, [
    textCell('A3', '期间', STYLE.META_LABEL), textCell('B3', periodLabel(frozen.meta), STYLE.META_VALUE), textCell('C3', '出单日期', STYLE.META_LABEL),
    textCell('D3', frozen.meta.issuedDate, STYLE.META_VALUE), textCell('E3', '币种', STYLE.META_LABEL), textCell('F3', frozen.meta.currency, STYLE.META_VALUE),
    textCell('G3', `精度 ${frozen.meta.roundingDigits} 位`, STYLE.META_VALUE),
  ], 22);
  const headers = ['序号', '账期', '仓库', '仓租（吨天/型号）小计', '包库月租小计', '装卸小计', '附加费小计', '装柜费小计', '分仓月度合计'];
  addRow(sheet, 4, headers.map((label, i) => textCell(`${String.fromCharCode(65 + i)}4`, label, STYLE.HEADER, { align: 'center', wrap: true })), 36);
  const start = 5;
  frozen.groups.forEach((group, index) => {
    const r = start + index; const pos = positions.groups[index]; const ev = evaluation.groups[index];
    const meta = (role, sourcePath) => ({ role, sourcePath, groupIndex: index });
    addRow(sheet, r, [
      numberCell(`A${r}`, index + 1, FMT.INTEGER, STYLE.DATA, { align: 'center' }), textCell(`B${r}`, group.month, STYLE.DATA), textCell(`C${r}`, group.warehouseName, STYLE.DATA),
      formulaCell(`D${r}`, `ROUND(仓储明细!J${pos.storage}+型号仓租明细!E${pos.modelStorage},2)`, ev.rentTotal, FMT.MONEY, meta('month_warehouse.storage_subtotal', `groups[${index}].storage.subtotal+modelStorage.subtotal`)),
      formulaCell(`E${r}`, `ROUND(包库租金明细!G${pos.storagePackage},2)`, ev.storagePackage.totals.amount, FMT.MONEY, meta('month_warehouse.storage_package_subtotal', `groups[${index}].storagePackage.subtotal`)),
      formulaCell(`F${r}`, `ROUND(装卸明细!I${pos.handling},2)`, ev.handling.totals.amount, FMT.MONEY, meta('month_warehouse.handling_subtotal', `groups[${index}].handling.subtotal`)),
      formulaCell(`G${r}`, `ROUND(附加费明细!I${pos.surcharge},2)`, ev.surcharge.totals.amount, FMT.MONEY, meta('month_warehouse.surcharge_subtotal', `groups[${index}].surcharge.subtotal`)),
      formulaCell(`H${r}`, `ROUND(装柜核对!H${pos.containerFee},2)`, ev.containerFee.totals.amount, FMT.MONEY, meta('month_warehouse.container_fee_subtotal', `groups[${index}].containerFee.subtotal`)),
      formulaCell(`I${r}`, `ROUND(SUM(D${r}:H${r}),2)`, ev.groupTotal, FMT.MONEY, meta('month_warehouse.total', `groups[${index}].subtotal`)),
    ], 24);
  });
  const total = start + frozen.groups.length; const last = total - 1;
  const tm = (role, sourcePath) => ({ role, sourcePath, groupIndex: null });
  addRow(sheet, total, [
    textCell(`A${total}`, '合计', STYLE.TOTAL, { align: 'center' }), textCell(`B${total}`, '', STYLE.TOTAL), textCell(`C${total}`, '', STYLE.TOTAL),
    formulaCell(`D${total}`, `ROUND(SUM(D${start}:D${last}),2)`, evaluation.invoiceTotals.storageSubtotal, FMT.MONEY, tm('month_warehouse.storage_grand_total', 'invoiceTotals.storageSubtotal'), STYLE.TOTAL),
    formulaCell(`E${total}`, `ROUND(SUM(E${start}:E${last}),2)`, evaluation.invoiceTotals.storagePackageSubtotal, FMT.MONEY, tm('month_warehouse.storage_package_grand_total', 'invoiceTotals.storagePackageSubtotal'), STYLE.TOTAL),
    formulaCell(`F${total}`, `ROUND(SUM(F${start}:F${last}),2)`, evaluation.invoiceTotals.handlingSubtotal, FMT.MONEY, tm('month_warehouse.handling_grand_total', 'invoiceTotals.handlingSubtotal'), STYLE.TOTAL),
    formulaCell(`G${total}`, `ROUND(SUM(G${start}:G${last}),2)`, evaluation.invoiceTotals.surchargeSubtotal, FMT.MONEY, tm('month_warehouse.surcharge_grand_total', 'invoiceTotals.surchargeSubtotal'), STYLE.TOTAL),
    formulaCell(`H${total}`, `ROUND(SUM(H${start}:H${last}),2)`, evaluation.invoiceTotals.containerFeeSubtotal, FMT.MONEY, tm('month_warehouse.container_fee_grand_total', 'invoiceTotals.containerFeeSubtotal'), STYLE.TOTAL),
    formulaCell(`I${total}`, `ROUND(SUM(I${start}:I${last}),2)`, evaluation.invoiceTotals.preRoundingTotal, FMT.MONEY, tm('month_warehouse.grand_total', 'invoiceTotals.preRoundingTotal'), STYLE.TOTAL),
  ], 26);
  addMerge(sheet, `A${total}:C${total}`, STYLE.TOTAL);
  const noteRow = total + 2;
  addRow(sheet, noteRow, [textCell(`A${noteRow}`, '分月分仓合计按五类费用分列：仓租（所选吨天/型号算法）、包库月租、装卸、附加费、装柜费；最终应收与舍入差额见“费用汇总”。', STYLE.NOTE, { wrap: true })], 32);
  addMerge(sheet, `A${noteRow}:I${noteRow}`, STYLE.NOTE);
  sheet.autoFilter = { from: 'A4', to: `I${last}` }; sheet.page.printArea = `A1:I${noteRow}`;
  return { sheet, totalsRow: total };
}

export function buildSummaryPair(frozen, positions) {
  const evaluation = evaluateInvoice(frozen);
  const monthly = buildMonthlySummary(frozen, evaluation, positions);
  return { sheets: [buildInvoiceSummary(frozen, evaluation, monthly.totalsRow), monthly.sheet], evaluation, monthlyTotalsRow: monthly.totalsRow };
}
