import { FMT, LABELS, STYLE } from './constants.mjs';
import { toExcelNumber } from './fixed.mjs';
import { addMerge, addRow, createSheet, formulaCell, numberCell, textCell } from './plan-utils.mjs';
import { detailMeta, headerFooter, pageFor, periodLabel } from './sheet-frame.mjs';

const COLUMNS = [24, 12, 12, 24, 34, 10, 18, 22, 30];
const HEADERS = ['规范化柜号', '柜型', '业务日期', '收费仓（归属）', '参与仓（全部）', '数量', '柜型单价（元/柜，6 位）', '装柜费金额（元，固定项取 2 位）', '归属说明 / 备注'];
const LETTERS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I'];

function rowCells(row, r, style, gi, ri) {
  return [
    textCell(`A${r}`, row.normalizedContainerNo, style), textCell(`B${r}`, LABELS.containerType[row.containerType], style, { align: 'center' }),
    textCell(`C${r}`, row.businessDate, style, { align: 'center' }), textCell(`D${r}`, row.chargeWarehouseName, style),
    textCell(`E${r}`, row.participatingWarehouseNames.join('、'), style), numberCell(`F${r}`, toExcelNumber(row.quantity, 4), FMT.TONNES, style),
    numberCell(`G${r}`, toExcelNumber(row.unitPrice, 6), FMT.PRICE6, style),
    formulaCell(`H${r}`, `ROUND(F${r}*G${r},2)`, row.amount, FMT.MONEY,
      { role: 'container_fee.amount', sourcePath: `groups[${gi}].containerFee.rows[${ri}].amount`, groupIndex: gi, rowIndex: ri }, style),
    textCell(`I${r}`, row.note ?? '', style),
  ];
}

function subtotalCells(group, ev, start, end, r, gi) {
  const cells = LETTERS.map((letter) => ({ address: `${letter}${r}`, value: null, style: STYLE.SUBTOTAL, align: 'right' }));
  const nonempty = end >= start;
  cells[0] = textCell(`A${r}`, `装柜费小计｜${group.month}｜收费仓：${group.warehouseName}`, STYLE.SUBTOTAL);
  cells[5] = formulaCell(`F${r}`, nonempty ? `ROUND(SUM(F${start}:F${end}),4)` : 'ROUND(0,4)', ev.totals.quantity, FMT.TONNES,
    { role: 'container_fee.subtotal_quantity', sourcePath: null, groupIndex: gi, rowIndex: null }, STYLE.SUBTOTAL);
  cells[7] = formulaCell(`H${r}`, nonempty ? `ROUND(SUM(H${start}:H${end}),2)` : 'ROUND(0,2)', ev.totals.amount, FMT.MONEY,
    { role: 'container_fee.subtotal_amount', sourcePath: `groups[${gi}].containerFee.subtotal`, groupIndex: gi, rowIndex: null }, STYLE.SUBTOTAL);
  return cells;
}

export function buildContainerSheet(frozen, evaluation) {
  const meta = frozen.meta;
  const sheet = createSheet('装柜核对', COLUMNS, pageFor('A1:I1', '1:4', 'A:B'));
  sheet.headerFooter = headerFooter(meta);
  addRow(sheet, 1, [textCell('A1', `装柜核对 / 收费仓归属（公式核对）｜${meta.ownerName}｜${periodLabel(meta)}`, STYLE.TITLE, { align: 'left' })], 30);
  sheet.merges.push({ range: 'A1:I1', style: STYLE.TITLE });
  const frame = detailMeta(meta, 9); addRow(sheet, 2, frame.rows[0], 22); addRow(sheet, 3, frame.rows[1], 22); frame.merges.forEach((range) => addMerge(sheet, range, STYLE.META_VALUE));
  addRow(sheet, 4, HEADERS.map((label, i) => textCell(`${LETTERS[i]}4`, label, STYLE.HEADER, { align: 'center', wrap: true })), 36);
  const positions = { groups: [] };
  let cursor = 5;
  frozen.groups.forEach((group, gi) => {
    const band = cursor;
    addRow(sheet, band, [textCell(`A${band}`, `账期 ${group.month}｜收费仓归属：${group.warehouseName}｜装柜核对与装柜费明细`, STYLE.BAND, { align: 'left' })], 24);
    addMerge(sheet, `A${band}:I${band}`, STYLE.BAND); cursor += 1;
    const start = cursor;
    group.containerFee.rows.forEach((row, ri) => { addRow(sheet, cursor, rowCells(row, cursor, ri % 2 ? STYLE.DATA_ALT : STYLE.DATA, gi, ri), 22); cursor += 1; });
    const subtotal = cursor;
    addRow(sheet, subtotal, subtotalCells(group, evaluation.groups[gi].containerFee, start, cursor - 1, subtotal, gi), 25);
    addMerge(sheet, `A${subtotal}:E${subtotal}`, STYLE.SUBTOTAL); positions.groups.push({ containerFee: subtotal }); cursor += 1;
    if (gi < frozen.groups.length - 1) { addRow(sheet, cursor, [], 8); cursor += 1; }
  });
  const noteRow = cursor + 1;
  addRow(sheet, noteRow, [textCell(`A${noteRow}`, '口径：同一业务日+规范化柜号全账单只允许一行收费；收费仓取自计费归集结果，参与仓列出跨仓实际参与方。有柜号须显式柜型；单价按冻结输入，公式不按大/小柜硬编码费率。', STYLE.NOTE, { wrap: true })], 32);
  addRow(sheet, noteRow + 1, [textCell(`A${noteRow + 1}`, '本页同时承担装柜核对、收费仓归属与装柜费明细，是 BILL-R2 完整费用类型要求的受控新增页；不沿用旧生成器字面柜价，不更改箱号/归属。', STYLE.NOTE, { wrap: true })], 30);
  addMerge(sheet, `A${noteRow}:I${noteRow}`, STYLE.NOTE); addMerge(sheet, `A${noteRow + 1}:I${noteRow + 1}`, STYLE.NOTE);
  sheet.page.printArea = `A1:I${noteRow + 1}`;
  return { sheet, positions };
}
