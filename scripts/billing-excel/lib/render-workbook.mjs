import ExcelJS from 'exceljs';
import { FMT, STALE_SENTINEL, STYLE } from './constants.mjs';
import { toExcelNumber } from './fixed.mjs';

const C = {
  navy: 'FF17365D', blue: 'FFDCEAF7', band: 'FF2F75B5', pale: 'FFEAF3FB', green: 'FFE2EFDA', greenDark: 'FF375623',
  gray: 'FFF2F2F2', grayText: 'FF44546A', border: 'FF9EB6C3', white: 'FFFFFFFF', text: 'FF1F2937',
};
const thin = { style: 'thin', color: { argb: C.border } };
const medium = { style: 'medium', color: { argb: 'FF5B7F95' } };
const allBorders = { top: thin, left: thin, bottom: thin, right: thin };

function styleSpec(style) {
  if (style === STYLE.TITLE) return { fill: C.navy, color: C.white, bold: true, size: 15, border: { bottom: medium }, align: 'left' };
  if (style === STYLE.BAND) return { fill: C.band, color: C.white, bold: true, size: 11, align: 'left' };
  if (style === STYLE.META_LABEL) return { fill: C.pale, bold: true, align: 'left' };
  if (style === STYLE.META_VALUE) return { align: 'left' };
  if (style === STYLE.HEADER) return { fill: C.blue, bold: true, border: { ...allBorders, bottom: medium }, align: 'center', wrap: true };
  if (style === STYLE.DATA || style === STYLE.DATA_ALT) return { fill: style === STYLE.DATA_ALT ? C.pale : null, border: allBorders, align: 'left' };
  if (style === STYLE.SUBTOTAL) return { fill: C.green, color: C.greenDark, bold: true, border: { ...allBorders, bottom: medium }, align: 'right' };
  if (style === STYLE.TOTAL) return { fill: C.green, color: C.greenDark, bold: true, border: { ...allBorders, top: medium, bottom: medium }, align: 'right' };
  return { fill: C.gray, color: C.grayText, size: 9, border: null, align: 'left', wrap: true };
}

function applyStyle(cell, style, options = {}) {
  const spec = styleSpec(style);
  cell.font = { name: 'Microsoft YaHei', size: spec.size || 10, bold: !!spec.bold, color: { argb: spec.color || C.text } };
  if (spec.fill) cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: spec.fill } };
  if (spec.border) cell.border = spec.border;
  cell.alignment = { vertical: style === STYLE.NOTE ? 'top' : 'middle', horizontal: options.align || spec.align || 'left', wrapText: options.wrap ?? spec.wrap ?? false };
}

function scaleForFormat(numFmt) {
  if (numFmt === FMT.INTEGER) return 0;
  if (numFmt === FMT.TONNES) return 4;
  if (numFmt === FMT.RAW10) return 10;
  if (numFmt === FMT.PRICE6) return 6;
  return 2;
}

function rangeBounds(range) {
  const [start, end] = range.split(':');
  const a = /^([A-Z]+)(\d+)$/.exec(start); const b = /^([A-Z]+)(\d+)$/.exec(end);
  return { c1: colNumber(a[1]), r1: Number(a[2]), c2: colNumber(b[1]), r2: Number(b[2]) };
}

function colNumber(letters) {
  return [...letters].reduce((total, ch) => total * 26 + ch.charCodeAt(0) - 64, 0);
}

function applyMerges(ws, sheet) {
  for (const merge of sheet.merges) {
    ws.mergeCells(merge.range);
    const bounds = rangeBounds(merge.range);
    for (let r = bounds.r1; r <= bounds.r2; r++) {
      for (let c = bounds.c1; c <= bounds.c2; c++) applyStyle(ws.getCell(r, c), merge.style);
    }
  }
}

function formulaResult(spec, cacheMode) {
  if (cacheMode === 'stale') return STALE_SENTINEL;
  return toExcelNumber(spec.expected, scaleForFormat(spec.numFmt), `公式 ${spec.address}`);
}

function writeCell(cell, spec, sheetName, options) {
  if (spec.formula !== undefined) {
    let formula = spec.formula;
    if (options.injectFault && options.injectFault.cell === `${sheetName}!${spec.address}`) {
      formula = formula.replace(/,(\d+)\)$/, `+${options.injectFault.delta || '0.01'},$1)`);
    }
    cell.value = { formula, result: formulaResult(spec, options.cacheMode) };
  } else if (spec.value !== undefined && spec.value !== null) {
    cell.value = spec.value;
  }
  if (spec.numFmt) cell.numFmt = spec.numFmt;
  applyStyle(cell, spec.style, { align: spec.align, wrap: spec.wrap });
}

function renderSheet(wb, sheet, options) {
  const ws = wb.addWorksheet(sheet.name);
  ws.columns = sheet.columns;
  for (const row of sheet.rows) if (row.height !== undefined) ws.getRow(row.index).height = row.height;
  applyMerges(ws, sheet);
  for (const row of sheet.rows) {
    for (const spec of row.cells) writeCell(ws.getCell(spec.address), spec, sheet.name, options);
  }
  ws.views = [sheet.views];
  ws.pageSetup = sheet.page;
  ws.headerFooter = sheet.headerFooter;
  if (sheet.autoFilter) ws.autoFilter = sheet.autoFilter;
}

function workbookDates(meta) {
  const parsed = new Date(`${meta.issuedDate}T00:00:00Z`);
  const valid = Number.isFinite(parsed.getTime());
  return { created: valid ? parsed : new Date('2027-01-01T00:00:00Z'), modified: valid ? parsed : new Date('2027-01-01T00:00:00Z') };
}

export function renderPlanToWorkbook(plan, options = {}) {
  const { cacheMode = 'export', injectFault = null } = options;
  const wb = new ExcelJS.Workbook();
  wb.creator = 'billing-excel controlled-template-engine'; wb.lastModifiedBy = 'billing-excel controlled-template-engine';
  wb.title = `公式核对 Excel｜${plan.meta.invoiceNo}｜${plan.meta.versionLabel}`;
  wb.subject = '计费核对公式工作簿（ExcelJS 直出）';
  wb.description = `受控模板 ${plan.templateKey}@${plan.templateVersion}；仅为核对副本，非会计凭证。`;
  wb.keywords = plan.templateMode ? 'controlled-template,placeholder' : 'billing,reconciliation,formula-cache';
  Object.assign(wb, workbookDates(plan.meta));
  wb.calcProperties = { fullCalcOnLoad: true };
  const renderOptions = { cacheMode, injectFault };
  plan.sheets.forEach((sheet) => renderSheet(wb, sheet, renderOptions));
  return wb;
}

export async function workbookToBuffer(wb) {
  return Buffer.from(await wb.xlsx.writeBuffer());
}
