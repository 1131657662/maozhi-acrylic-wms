import { FMT, STYLE } from './constants.mjs';
import { toExcelNumber } from './fixed.mjs';
import { addMerge, addRow, createSheet, formulaCell, numberCell, textCell } from './plan-utils.mjs';
import { headerFooter, pageFor, periodLabel } from './sheet-frame.mjs';

const COLUMNS = [22, 14, 20, 18, 24, 30];
const HEADERS = ['商品型号', '业务日期', '计费吨（分摊输入）', '吨天单价（元，6 位）', '仓租金额（元，逐型号日取分后冻结）', '备注'];
const LETTERS = ['A', 'B', 'C', 'D', 'E', 'F'];

function metaRows(meta) {
  return [
    [textCell('A2', '货主', STYLE.META_LABEL), textCell('B2', meta.ownerName, STYLE.META_VALUE), textCell('D2', '费用单号', STYLE.META_LABEL), textCell('E2', meta.invoiceNo, STYLE.META_VALUE)],
    [textCell('A3', '口径', STYLE.META_LABEL), textCell('B3', `冻结公开快照 · 型号版逐日分摊取分`, STYLE.META_VALUE), textCell('D3', '版本', STYLE.META_LABEL), textCell('E3', meta.versionLabel, STYLE.META_VALUE)],
  ];
}

function rowCells(row, r, style, gi, ri) {
  return [
    textCell(`A${r}`, row.modelName, style), textCell(`B${r}`, row.date, style, { align: 'center' }),
    numberCell(`C${r}`, toExcelNumber(row.tonnes, 4), FMT.TONNES, style), numberCell(`D${r}`, toExcelNumber(row.unitPrice, 6), FMT.PRICE6, style),
    formulaCell(`E${r}`, `ROUND(C${r}*D${r},2)`, row.amount, FMT.MONEY,
      { role: 'model_storage.amount', sourcePath: `groups[${gi}].modelStorage.rows[${ri}].amount`, groupIndex: gi, rowIndex: ri }, style),
    textCell(`F${r}`, row.note ?? '', style),
  ];
}

function subtotalCells(group, ev, start, end, r, gi) {
  const cells = LETTERS.map((letter) => ({ address: `${letter}${r}`, value: null, style: STYLE.SUBTOTAL, align: 'right' }));
  const nonempty = end >= start;
  cells[0] = textCell(`A${r}`, `型号仓租小计｜${group.month}｜${group.warehouseName}`, STYLE.SUBTOTAL);
  cells[2] = formulaCell(`C${r}`, nonempty ? `ROUND(SUM(C${start}:C${end}),4)` : 'ROUND(0,4)', ev.totals.tonnes, FMT.TONNES, { role: 'model_storage.subtotal_tonnes', sourcePath: null, groupIndex: gi, rowIndex: null }, STYLE.SUBTOTAL);
  cells[4] = formulaCell(`E${r}`, nonempty ? `ROUND(SUM(E${start}:E${end}),2)` : 'ROUND(0,2)', ev.totals.amount, FMT.MONEY, { role: 'model_storage.subtotal_amount', sourcePath: `groups[${gi}].modelStorage.subtotal`, groupIndex: gi, rowIndex: null }, STYLE.SUBTOTAL);
  return cells;
}

export function buildModelStorageSheet(frozen, evaluation) {
  const meta = frozen.meta;
  const sheet = createSheet('型号仓租明细', COLUMNS, pageFor('A1:F1', '1:4', 'A:B'));
  sheet.headerFooter = headerFooter(meta);
  addRow(sheet, 1, [textCell('A1', `型号仓租明细（公式核对）｜${meta.ownerName}｜${periodLabel(meta)}`, STYLE.TITLE, { align: 'left' })], 30);
  sheet.merges.push({ range: 'A1:F1', style: STYLE.TITLE });
  const rowsMeta = metaRows(meta); addRow(sheet, 2, rowsMeta[0], 22); addRow(sheet, 3, rowsMeta[1], 22);
  addRow(sheet, 4, HEADERS.map((label, i) => textCell(`${LETTERS[i]}4`, label, STYLE.HEADER, { align: 'center', wrap: true })), 36);
  const positions = { groups: [] };
  let cursor = 5;
  frozen.groups.forEach((group, gi) => {
    const band = cursor;
    addRow(sheet, band, [textCell(`A${band}`, `账期 ${group.month}｜仓库 ${group.warehouseName}｜型号版逐日分摊`, STYLE.BAND, { align: 'left' })], 24);
    addMerge(sheet, `A${band}:F${band}`, STYLE.BAND); cursor += 1;
    const start = cursor;
    group.modelStorage.rows.forEach((row, ri) => { addRow(sheet, cursor, rowCells(row, cursor, ri % 2 ? STYLE.DATA_ALT : STYLE.DATA, gi, ri), 22); cursor += 1; });
    const subtotal = cursor;
    addRow(sheet, subtotal, subtotalCells(group, evaluation.groups[gi].modelStorage, start, cursor - 1, subtotal, gi), 25);
    addMerge(sheet, `A${subtotal}:B${subtotal}`, STYLE.SUBTOTAL); positions.groups.push({ modelStorage: subtotal }); cursor += 1;
    if (gi < frozen.groups.length - 1) { addRow(sheet, cursor, [], 8); cursor += 1; }
  });
  const noteRow = cursor + 1;
  addRow(sheet, noteRow, [textCell(`A${noteRow}`, '口径：每行由计费服务按“型号×业务日”完成分摊并先四舍五入到分；本页只显示冻结的计费吨、单价、金额并用公式核对，不另造分摊算法。', STYLE.NOTE, { wrap: true })], 32);
  addRow(sheet, noteRow + 1, [textCell(`A${noteRow + 1}`, '当 meta.storageAlgorithm=model_day 时本页为所选仓租明细；吨天页保持零结转占位。R3/R4 无型号版原件，本页是受控新增版式，沿用月报标题带/表头/小计语言。', STYLE.NOTE, { wrap: true })], 30);
  addMerge(sheet, `A${noteRow}:F${noteRow}`, STYLE.NOTE); addMerge(sheet, `A${noteRow + 1}:F${noteRow + 1}`, STYLE.NOTE);
  sheet.page.printArea = `A1:F${noteRow + 1}`;
  return { sheet, positions };
}
