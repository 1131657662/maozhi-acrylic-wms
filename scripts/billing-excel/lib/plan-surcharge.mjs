import { FMT, LABELS, STYLE } from './constants.mjs';
import { toExcelNumber } from './fixed.mjs';
import { addMerge, addRow, createSheet, formulaCell, numberCell, textCell } from './plan-utils.mjs';
import { detailMeta, headerFooter, pageFor, periodLabel } from './sheet-frame.mjs';

const COLUMNS = [22, 22, 12, 34, 15, 10, 16, 24, 20, 28];
const HEADERS = ['附加费名称（含负向调整）', '计量方式', '业务日期', '依据 / 来源说明', '数量（可负）', '单位', '单价（元，6 位）', '原始/记账金额（元）', '对外显示金额（元）', '备注'];
const LETTERS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J'];
const blank = (r, col, fmt, style) => ({ address: `${col}${r}`, value: null, style, align: 'right', numFmt: fmt });

function rowCells(row, r, style, gi, ri) {
  const prefix = `groups[${gi}].surcharge.rows[${ri}]`; const qty = row.mode === 'quantity_price';
  const raw = qty
    ? formulaCell(`H${r}`, `ROUND(E${r}*G${r},10)`, row.rawAmount, FMT.RAW10, { role: 'surcharge.raw_amount', sourcePath: `${prefix}.rawAmount`, groupIndex: gi, rowIndex: ri }, style)
    : numberCell(`H${r}`, toExcelNumber(row.rawAmount, 10), FMT.RAW10, style);
  const visible = qty
    ? formulaCell(`I${r}`, `ROUND(H${r},2)`, row.amount, FMT.MONEY, { role: 'surcharge.amount', sourcePath: `${prefix}.amount`, groupIndex: gi, rowIndex: ri }, style)
    : numberCell(`I${r}`, toExcelNumber(row.amount, 2), FMT.MONEY, style);
  return [
    textCell(`A${r}`, row.name, style), textCell(`B${r}`, LABELS.surchargeMode[row.mode], style), textCell(`C${r}`, row.date, style, { align: 'center' }), textCell(`D${r}`, row.basis, style),
    qty ? numberCell(`E${r}`, toExcelNumber(row.quantity, 4), FMT.TONNES, style) : blank(r, 'E', FMT.TONNES, style),
    qty ? textCell(`F${r}`, row.unit, style, { align: 'center' }) : { address: `F${r}`, value: null, style, align: 'center' },
    qty ? numberCell(`G${r}`, toExcelNumber(row.unitPrice, 6), FMT.PRICE6, style) : blank(r, 'G', FMT.PRICE6, style),
    raw, visible, textCell(`J${r}`, row.note ?? '', style),
  ];
}

function subtotalCells(group, ev, start, end, r, gi) {
  const cells = LETTERS.map((letter) => ({ address: `${letter}${r}`, value: null, style: STYLE.SUBTOTAL, align: 'right' }));
  const nonempty = end >= start;
  cells[0] = textCell(`A${r}`, `附加费小计｜${group.month}｜${group.warehouseName}`, STYLE.SUBTOTAL);
  cells[7] = formulaCell(`H${r}`, nonempty ? `ROUND(SUM(H${start}:H${end}),10)` : 'ROUND(0,10)', ev.totals.rawSubtotal, FMT.RAW10,
    { role: 'surcharge.raw_subtotal', sourcePath: `groups[${gi}].surcharge.rawSubtotal`, groupIndex: gi, rowIndex: null }, STYLE.SUBTOTAL);
  cells[8] = formulaCell(`I${r}`, `ROUND(H${r},2)`, ev.totals.amount, FMT.MONEY,
    { role: 'surcharge.subtotal_amount', sourcePath: `groups[${gi}].surcharge.subtotal`, groupIndex: gi, rowIndex: null }, STYLE.SUBTOTAL);
  return cells;
}

export function buildSurchargeSheet(frozen, evaluation) {
  const meta = frozen.meta;
  const sheet = createSheet('附加费明细', COLUMNS, pageFor('A1:J1', '1:4', 'A:B'));
  sheet.headerFooter = headerFooter(meta);
  addRow(sheet, 1, [textCell('A1', `附加费明细（公式核对）｜${meta.ownerName}｜${periodLabel(meta)}`, STYLE.TITLE, { align: 'left' })], 30);
  sheet.merges.push({ range: 'A1:J1', style: STYLE.TITLE });
  const frame = detailMeta(meta, 10); addRow(sheet, 2, frame.rows[0], 22); addRow(sheet, 3, frame.rows[1], 22); frame.merges.forEach((range) => addMerge(sheet, range, STYLE.META_VALUE));
  addRow(sheet, 4, HEADERS.map((label, i) => textCell(`${LETTERS[i]}4`, label, STYLE.HEADER, { align: 'center', wrap: true })), 38);
  const positions = { groups: [] }; let cursor = 5;
  frozen.groups.forEach((group, gi) => {
    const band = cursor;
    addRow(sheet, band, [textCell(`A${band}`, `账期 ${group.month}｜仓库 ${group.warehouseName}｜附加费/调整（含负向）`, STYLE.BAND, { align: 'left' })], 24);
    addMerge(sheet, `A${band}:J${band}`, STYLE.BAND); cursor += 1;
    const start = cursor;
    group.surcharge.rows.forEach((row, ri) => { addRow(sheet, cursor, rowCells(row, cursor, ri % 2 ? STYLE.DATA_ALT : STYLE.DATA, gi, ri), 22); cursor += 1; });
    const subtotal = cursor;
    addRow(sheet, subtotal, subtotalCells(group, evaluation.groups[gi].surcharge, start, cursor - 1, subtotal, gi), 25);
    addMerge(sheet, `A${subtotal}:G${subtotal}`, STYLE.SUBTOTAL); positions.groups.push({ surcharge: subtotal }); cursor += 1;
    if (gi < frozen.groups.length - 1) { addRow(sheet, cursor, [], 8); cursor += 1; }
  });
  const noteRow = cursor + 1;
  addRow(sheet, noteRow, [textCell(`A${noteRow}`, '口径：数量×单价行按 ROUND(可负数量×6位单价,10) 得原始金额，显示2位；直接应收为冻结的两位金额（原始列扩为10位）；正/负调整与冲减均保留符号，不截断为0。待定价不是0，不进入本文件。', STYLE.NOTE, { wrap: true })], 38);
  addRow(sheet, noteRow + 1, [textCell(`A${noteRow + 1}`, '本页为完整费用类型受控新增页：沿用月报标题带/表头/小计语言，新增负数调整表达、原始高精度/显示2位双列；不重定义附加费金额。', STYLE.NOTE, { wrap: true })], 30);
  addMerge(sheet, `A${noteRow}:J${noteRow}`, STYLE.NOTE); addMerge(sheet, `A${noteRow + 1}:J${noteRow + 1}`, STYLE.NOTE);
  sheet.page.printArea = `A1:J${noteRow + 1}`;
  return { sheet, positions };
}
