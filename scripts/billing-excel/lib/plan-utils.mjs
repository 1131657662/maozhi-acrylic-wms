import { STYLE } from './constants.mjs';

export function colLetter(col) {
  let n = col;
  let out = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    out = String.fromCharCode(65 + rem) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out;
}

export function createSheet(name, columns, pageConfig) {
  return {
    name, columns: columns.map((width) => ({ width })), rows: [], merges: [], page: pageConfig,
    views: { state: 'frozen', ySplit: 4, showGridLines: false }, headerFooter: {},
  };
}

export function textCell(address, value, style = STYLE.DATA, options = {}) {
  return { address, value: String(value), style, align: options.align || 'left', wrap: !!options.wrap, numFmt: options.numFmt };
}

export function numberCell(address, value, numFmt, style = STYLE.DATA, options = {}) {
  return { address, value, numFmt, style, align: options.align || 'right' };
}

export function formulaCell(address, formula, expected, numFmt, metadata, style = STYLE.DATA) {
  return {
    address, formula: formula.replace(/^=/, ''), expected, numFmt, style, align: 'right', wrap: false,
    role: metadata.role, sourcePath: metadata.sourcePath || null, groupIndex: metadata.groupIndex ?? null, rowIndex: metadata.rowIndex ?? null,
  };
}

export function addRow(sheet, index, cells, height = undefined) {
  const row = { index, cells };
  if (height !== undefined) row.height = height;
  sheet.rows.push(row);
  return row;
}

export function addMerge(sheet, range, style) {
  sheet.merges.push({ range, style });
}

export function columnsRange(startCol, endCol, length) {
  return Array.from({ length }, (_, index) => colLetter(startCol + index));
}

export function setPage(sheet, config) {
  Object.assign(sheet.page, config);
}

export function addFormulaMetadata(plan, sheet) {
  for (const row of sheet.rows) {
    for (const cell of row.cells) {
      if (cell.formula) {
        plan.formulas.push({
          sheet: sheet.name, cell: cell.address, formula: `=${cell.formula}`, expected: cell.expected, numFmt: cell.numFmt,
          role: cell.role, sourcePath: cell.sourcePath, groupIndex: cell.groupIndex, rowIndex: cell.rowIndex,
        });
      }
    }
  }
}
