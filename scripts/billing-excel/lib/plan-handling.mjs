import { FMT, LABELS, STYLE } from './constants.mjs';
import { toExcelNumber } from './fixed.mjs';
import { addMerge, addRow, createSheet, formulaCell, numberCell, textCell } from './plan-utils.mjs';
import { detailMeta, headerFooter, pageFor, periodLabel } from './sheet-frame.mjs';

const COLUMNS = [16, 12, 19, 22, 12, 15, 16, 24, 20, 28];
const HEADERS = ['商品型号', '业务日期', '来源单号', '费用项', '方向', '吨数（可负）', '单价（元/吨，6 位）', '原始/记账金额（元，公式）', '对外显示金额（元，公式）', '备注'];
const LETTERS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J'];

function blankRow(r, style) {
  return LETTERS.map((letter) => ({ address: `${letter}${r}`, value: null, style, align: 'right' }));
}

function rowCells(row, r, style, gi, ri, algorithm) {
  const meta = (role, field) => ({ role, sourcePath: `groups[${gi}].handling.rows[${ri}].${field}`, groupIndex: gi, rowIndex: ri });
  const rawFormula = algorithm === 'tonne_day' ? `ROUND(F${r}*G${r},10)` : `ROUND(F${r}*G${r},2)`;
  return [
    textCell(`A${r}`, row.modelName ?? '按吨位汇总', style), textCell(`B${r}`, row.date, style, { align: 'center' }), textCell(`C${r}`, row.documentNo, style), textCell(`D${r}`, row.itemName, style),
    textCell(`E${r}`, LABELS.direction[row.direction], style, { align: 'center' }), numberCell(`F${r}`, toExcelNumber(row.tonnes, 4), FMT.TONNES, style),
    numberCell(`G${r}`, toExcelNumber(row.unitPrice, 6), FMT.PRICE6, style), formulaCell(`H${r}`, rawFormula, row.rawAmount, FMT.RAW10, meta('handling.raw_amount', 'rawAmount'), style),
    formulaCell(`I${r}`, `ROUND(H${r},2)`, row.amount, FMT.MONEY, meta('handling.amount', 'amount'), style), textCell(`J${r}`, row.note ?? '', style),
  ];
}

function subtotalCells(group, ev, start, end, r, gi) {
  const cells = blankRow(r, STYLE.SUBTOTAL); const nonempty = end >= start;
  const meta = (role, source = null) => ({ role, sourcePath: source, groupIndex: gi, rowIndex: null });
  cells[0] = textCell(`A${r}`, `装卸小计｜${group.month}｜${group.warehouseName}`, STYLE.SUBTOTAL);
  cells[5] = formulaCell(`F${r}`, nonempty ? `ROUND(SUM(F${start}:F${end}),4)` : 'ROUND(0,4)', ev.totals.tonnes, FMT.TONNES, meta('handling.subtotal_tonnes'), STYLE.SUBTOTAL);
  cells[7] = formulaCell(`H${r}`, nonempty ? `ROUND(SUM(H${start}:H${end}),10)` : 'ROUND(0,10)', ev.totals.rawSubtotal, FMT.RAW10, meta('handling.raw_subtotal', `groups[${gi}].handling.rawSubtotal`), STYLE.SUBTOTAL);
  cells[8] = formulaCell(`I${r}`, `ROUND(H${r},2)`, ev.totals.amount, FMT.MONEY, meta('handling.subtotal_amount', `groups[${gi}].handling.subtotal`), STYLE.SUBTOTAL);
  return cells;
}

export function buildHandlingSheet(frozen, evaluation) {
  const meta = frozen.meta; const algorithm = meta.storageAlgorithm;
  const sheet = createSheet('装卸明细', COLUMNS, pageFor('A1:J1', '1:4', 'A:B'));
  sheet.headerFooter = headerFooter(meta);
  addRow(sheet, 1, [textCell('A1', `装卸明细（公式核对）｜${meta.ownerName}｜${periodLabel(meta)}`, STYLE.TITLE, { align: 'left' })], 30);
  sheet.merges.push({ range: 'A1:J1', style: STYLE.TITLE });
  const frame = detailMeta(meta, 10); addRow(sheet, 2, frame.rows[0], 22); addRow(sheet, 3, frame.rows[1], 22); frame.merges.forEach((range) => addMerge(sheet, range, STYLE.META_VALUE));
  addRow(sheet, 4, HEADERS.map((label, i) => textCell(`${LETTERS[i]}4`, label, STYLE.HEADER, { align: 'center', wrap: true })), 38);
  const positions = { groups: [] }; let cursor = 5;
  frozen.groups.forEach((group, gi) => {
    const band = cursor;
    addRow(sheet, band, [textCell(`A${band}`, `账期 ${group.month}｜仓库 ${group.warehouseName}｜装卸明细｜${algorithm === 'tonne_day' ? '吨位版高精度10位' : '型号版逐行取分2位'}`, STYLE.BAND, { align: 'left' })], 24);
    addMerge(sheet, `A${band}:J${band}`, STYLE.BAND); cursor += 1;
    const start = cursor;
    group.handling.rows.forEach((row, ri) => { addRow(sheet, cursor, rowCells(row, cursor, ri % 2 ? STYLE.DATA_ALT : STYLE.DATA, gi, ri, algorithm), 22); cursor += 1; });
    const subtotal = cursor;
    addRow(sheet, subtotal, subtotalCells(group, evaluation.groups[gi].handling, start, cursor - 1, subtotal, gi), 25);
    addMerge(sheet, `A${subtotal}:E${subtotal}`, STYLE.SUBTOTAL); positions.groups.push({ handling: subtotal }); cursor += 1;
    if (gi < frozen.groups.length - 1) { addRow(sheet, cursor, [], 8); cursor += 1; }
  });
  const noteRow = cursor + 1;
  addRow(sheet, noteRow, [textCell(`A${noteRow}`, '口径：吨位版装卸按高精度 ROUND(吨数×6位单价,10) 进入未舍入合计，显示金额及可见小计为2位；型号版每行按型号已取分2位（H为记账金额扩10位）。负向调整允许负吨数/负金额，按对称 HALF_UP 核对。', STYLE.NOTE, { wrap: true })], 38);
  addRow(sheet, noteRow + 1, [textCell(`A${noteRow + 1}`, '本页取 R3/R4 月报装卸语义：标题带、业务日期、品项、入/出库与金额小计；新增型号列、负向调整表达、原始/显示双列与逐行冻结6位单价。', STYLE.NOTE, { wrap: true })], 30);
  addMerge(sheet, `A${noteRow}:J${noteRow}`, STYLE.NOTE); addMerge(sheet, `A${noteRow + 1}:J${noteRow + 1}`, STYLE.NOTE);
  sheet.page.printArea = `A1:J${noteRow + 1}`;
  return { sheet, positions };
}
