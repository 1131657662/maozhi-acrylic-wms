import { FMT, LABELS, STYLE } from './constants.mjs';
import { toExcelNumber } from './fixed.mjs';
import { addMerge, addRow, createSheet, formulaCell, numberCell, textCell } from './plan-utils.mjs';
import { detailMeta, headerFooter, pageFor, periodLabel } from './sheet-frame.mjs';

const COLUMNS = [24, 20, 34, 16, 10, 16, 20, 16, 28];
const HEADERS = ['协议标签（公开脱敏）', '计租方式', '依据 / 说明', '数量（面积等）', '单位', '月单价（元，6 位）', '月租金额（元，固定项取 2 位）', '生成方式', '备注'];
const LETTERS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I'];
const blank = (r, col, fmt = null) => ({ address: `${col}${r}`, value: null, style: STYLE.DATA, align: 'right', numFmt: fmt || undefined });

function rowCells(row, r, style, gi, ri) {
  const area = row.mode === 'area_unit_price';
  const amount = area
    ? formulaCell(`G${r}`, `ROUND(D${r}*F${r},2)`, row.amount, FMT.MONEY, { role: 'storage_package.amount', sourcePath: `groups[${gi}].storagePackage.rows[${ri}].amount`, groupIndex: gi, rowIndex: ri }, style)
    : numberCell(`G${r}`, toExcelNumber(row.amount, 2), FMT.MONEY, style);
  return [
    textCell(`A${r}`, row.agreementLabel, style), textCell(`B${r}`, LABELS.packageMode[row.mode], style, { align: 'center' }),
    textCell(`C${r}`, row.basis, style),
    area ? numberCell(`D${r}`, toExcelNumber(row.quantity, 4), FMT.TONNES, style) : blank(r, 'D', FMT.TONNES),
    area ? textCell(`E${r}`, row.unit, style, { align: 'center' }) : { address: `E${r}`, value: null, style, align: 'center' },
    area ? numberCell(`F${r}`, toExcelNumber(row.unitPrice, 6), FMT.PRICE6, style) : blank(r, 'F', FMT.PRICE6),
    amount, textCell(`H${r}`, area ? '公式核对' : '冻结值（非公式）', style, { align: 'center' }), textCell(`I${r}`, row.note ?? '', style),
  ];
}

function subtotalCells(group, ev, start, end, r, gi) {
  const cells = LETTERS.map((letter) => ({ address: `${letter}${r}`, value: null, style: STYLE.SUBTOTAL, align: 'right' }));
  const nonempty = end >= start;
  cells[0] = textCell(`A${r}`, `包库月租小计｜${group.month}｜${group.warehouseName}`, STYLE.SUBTOTAL);
  cells[6] = formulaCell(`G${r}`, nonempty ? `ROUND(SUM(G${start}:G${end}),2)` : 'ROUND(0,2)', ev.totals.amount, FMT.MONEY,
    { role: 'storage_package.subtotal_amount', sourcePath: `groups[${gi}].storagePackage.subtotal`, groupIndex: gi, rowIndex: null }, STYLE.SUBTOTAL);
  return cells;
}

export function buildPackageSheet(frozen, evaluation) {
  const meta = frozen.meta;
  const sheet = createSheet('包库租金明细', COLUMNS, pageFor('A1:I1', '1:4', 'A:B'));
  sheet.headerFooter = headerFooter(meta);
  addRow(sheet, 1, [textCell('A1', `包库租金明细（公式核对）｜${meta.ownerName}｜${periodLabel(meta)}`, STYLE.TITLE, { align: 'left' })], 30);
  sheet.merges.push({ range: 'A1:I1', style: STYLE.TITLE });
  const frame = detailMeta(meta, 9); addRow(sheet, 2, frame.rows[0], 22); addRow(sheet, 3, frame.rows[1], 22); frame.merges.forEach((range) => addMerge(sheet, range, STYLE.META_VALUE));
  addRow(sheet, 4, HEADERS.map((label, i) => textCell(`${LETTERS[i]}4`, label, STYLE.HEADER, { align: 'center', wrap: true })), 36);
  const positions = { groups: [] };
  let cursor = 5;
  frozen.groups.forEach((group, gi) => {
    const band = cursor;
    addRow(sheet, band, [textCell(`A${band}`, `账期 ${group.month}｜仓库 ${group.warehouseName}｜包库月租（独立分类）`, STYLE.BAND, { align: 'left' })], 24);
    addMerge(sheet, `A${band}:I${band}`, STYLE.BAND); cursor += 1;
    const start = cursor;
    group.storagePackage.rows.forEach((row, ri) => { addRow(sheet, cursor, rowCells(row, cursor, ri % 2 ? STYLE.DATA_ALT : STYLE.DATA, gi, ri), 22); cursor += 1; });
    const subtotal = cursor;
    addRow(sheet, subtotal, subtotalCells(group, evaluation.groups[gi].storagePackage, start, cursor - 1, subtotal, gi), 25);
    addMerge(sheet, `A${subtotal}:F${subtotal}`, STYLE.SUBTOTAL); positions.groups.push({ storagePackage: subtotal }); cursor += 1;
    if (gi < frozen.groups.length - 1) { addRow(sheet, cursor, [], 8); cursor += 1; }
  });
  const noteRow = cursor + 1;
  addRow(sheet, noteRow, [textCell(`A${noteRow}`, '口径：包库月租独立汇总，不伪装为吨天仓租、装卸或附加费。约定月租为冻结金额输入；面积×月单价行以公式核对后写冻结缓存。仅随单收租行进入本核对文件。', STYLE.NOTE, { wrap: true })], 32);
  addRow(sheet, noteRow + 1, [textCell(`A${noteRow + 1}`, '当组 storageMode=package 时本页为当月仓租明细，吨天/型号页保持零结转占位；可与同账单其他 ton_day 月份并存。R3/R4 无包库受控页，本页为新增规范版式。', STYLE.NOTE, { wrap: true })], 30);
  addMerge(sheet, `A${noteRow}:I${noteRow}`, STYLE.NOTE); addMerge(sheet, `A${noteRow + 1}:I${noteRow + 1}`, STYLE.NOTE);
  sheet.page.printArea = `A1:I${noteRow + 1}`;
  return { sheet, positions };
}
