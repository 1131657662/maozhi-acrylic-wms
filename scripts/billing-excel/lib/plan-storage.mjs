import { FMT, STYLE } from './constants.mjs';
import { toExcelNumber } from './fixed.mjs';
import { addMerge, addRow, createSheet, formulaCell, numberCell, textCell } from './plan-utils.mjs';
import { detailMeta, headerFooter, pageFor, periodLabel } from './sheet-frame.mjs';

const COLUMNS = [16, 12, 19, 24, 15, 15, 19, 18, 24, 18, 28];
const HEADERS = ['商品名称', '业务日期', '来源单号', '摘要', '日末库存 E(d)（吨）', '当日减少 N(d)（吨）', '日可计租 Q(d)=E+N（吨，公式）',
  '吨天单价（元，6 位）', '未舍入原始金额（元，公式）', '对外显示金额（元，公式）', '备注'];
const LETTERS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K'];

function rowCells(row, r, style, gi, ri) {
  const meta = (role, field) => ({ role, sourcePath: `groups[${gi}].storage.rows[${ri}].${field}`, groupIndex: gi, rowIndex: ri });
  return [
    textCell(`A${r}`, row.productName, style), textCell(`B${r}`, row.date, style, { align: 'center' }), textCell(`C${r}`, row.documentNo, style), textCell(`D${r}`, row.summary, style),
    numberCell(`E${r}`, toExcelNumber(row.endingTonnes, 4), FMT.TONNES, style), numberCell(`F${r}`, toExcelNumber(row.decreaseTonnes, 4), FMT.TONNES, style),
    formulaCell(`G${r}`, `ROUND(E${r}+F${r},4)`, row.chargeableTonnes, FMT.TONNES, meta('storage.chargeable_tonnes', 'chargeableTonnes'), style),
    numberCell(`H${r}`, toExcelNumber(row.unitPrice, 6), FMT.PRICE6, style),
    formulaCell(`I${r}`, `ROUND(G${r}*H${r},10)`, row.rawAmount, FMT.RAW10, meta('storage.raw_amount', 'rawAmount'), style),
    formulaCell(`J${r}`, `ROUND(I${r},2)`, row.amount, FMT.MONEY, meta('storage.amount', 'amount'), style), textCell(`K${r}`, row.note ?? '', style),
  ];
}

function subtotalCells(group, ev, start, end, r, gi) {
  const cells = LETTERS.map((letter) => ({ address: `${letter}${r}`, value: null, style: STYLE.SUBTOTAL, align: 'right' }));
  const nonempty = end >= start;
  const meta = (role, source = null) => ({ role, sourcePath: source, groupIndex: gi, rowIndex: null });
  cells[0] = textCell(`A${r}`, `仓储小计｜${group.month}｜${group.warehouseName}`, STYLE.SUBTOTAL);
  cells[6] = formulaCell(`G${r}`, nonempty ? `ROUND(SUM(G${start}:G${end}),4)` : 'ROUND(0,4)', ev.totals.chargeableTonnes, FMT.TONNES, meta('storage.subtotal_chargeable_tonnes'), STYLE.SUBTOTAL);
  cells[8] = formulaCell(`I${r}`, nonempty ? `ROUND(SUM(I${start}:I${end}),10)` : 'ROUND(0,10)', ev.totals.rawSubtotal, FMT.RAW10, meta('storage.raw_subtotal', `groups[${gi}].storage.rawSubtotal`), STYLE.SUBTOTAL);
  cells[9] = formulaCell(`J${r}`, `ROUND(I${r},2)`, ev.totals.amount, FMT.MONEY, meta('storage.subtotal_amount', `groups[${gi}].storage.subtotal`), STYLE.SUBTOTAL);
  return cells;
}

export function buildStorageSheet(frozen, evaluation) {
  const meta = frozen.meta;
  const sheet = createSheet('仓储明细', COLUMNS, pageFor('A1:K1', '1:4', 'A:B'));
  sheet.headerFooter = headerFooter(meta);
  addRow(sheet, 1, [textCell('A1', `仓储明细（吨位版日归集）｜${meta.ownerName}｜${periodLabel(meta)}`, STYLE.TITLE, { align: 'left' })], 30);
  sheet.merges.push({ range: 'A1:K1', style: STYLE.TITLE });
  const frame = detailMeta(meta, 11); addRow(sheet, 2, frame.rows[0], 22); addRow(sheet, 3, frame.rows[1], 22); frame.merges.forEach((range) => addMerge(sheet, range, STYLE.META_VALUE));
  addRow(sheet, 4, HEADERS.map((label, i) => textCell(`${LETTERS[i]}4`, label, STYLE.HEADER, { align: 'center', wrap: true })), 42);
  const positions = { groups: [] }; let cursor = 5;
  frozen.groups.forEach((group, gi) => {
    const band = cursor;
    addRow(sheet, band, [textCell(`A${band}`, `账期 ${group.month}｜仓库 ${group.warehouseName}｜${group.storageMode === 'package' ? '包库月（本页零占位）' : '吨位版吨天仓租明细'}`, STYLE.BAND, { align: 'left' })], 24);
    addMerge(sheet, `A${band}:K${band}`, STYLE.BAND); cursor += 1;
    const start = cursor;
    group.storage.rows.forEach((row, ri) => { addRow(sheet, cursor, rowCells(row, cursor, ri % 2 ? STYLE.DATA_ALT : STYLE.DATA, gi, ri), 24); cursor += 1; });
    const subtotal = cursor;
    addRow(sheet, subtotal, subtotalCells(group, evaluation.groups[gi].storage, start, cursor - 1, subtotal, gi), 25);
    addMerge(sheet, `A${subtotal}:F${subtotal}`, STYLE.SUBTOTAL); positions.groups.push({ storage: subtotal }); cursor += 1;
    if (gi < frozen.groups.length - 1) { addRow(sheet, cursor, [], 8); cursor += 1; }
  });
  const noteRow = cursor + 1;
  addRow(sheet, noteRow, [textCell(`A${noteRow}`, '口径：Q(d)=E(d)+N(d)（E=日末库存，N=当日减少；当日出库/减少当天仍计租）。吨位版未舍入金额=ROUND(Q×6位单价,10)，仅整张/分仓作用域最终舍入；行2位金额仅显示。', STYLE.NOTE, { wrap: true })], 38);
  addRow(sheet, noteRow + 1, [textCell(`A${noteRow + 1}`, '本页保留 R3/R4 月报标题带、商品/业务日期与仓租小计语义，按规范重制为日归集 E/N/Q 与 10 位原始金额/2 位可见金额双列；不沿用旧表的结存天数或字面费率。', STYLE.NOTE, { wrap: true })], 34);
  addMerge(sheet, `A${noteRow}:K${noteRow}`, STYLE.NOTE); addMerge(sheet, `A${noteRow + 1}:K${noteRow + 1}`, STYLE.NOTE);
  sheet.page.printArea = `A1:K${noteRow + 1}`;
  return { sheet, positions };
}
