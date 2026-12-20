import { PAGE_DEFAULTS, STYLE, TEMPLATE_KEY, TEMPLATE_VERSION } from './constants.mjs';
import { colLetter, textCell } from './plan-utils.mjs';

export function escapeHeaderText(value) {
  return String(value).replace(/&/g, '&&');
}

export function periodLabel(meta) {
  return meta.periodFrom === meta.periodTo ? meta.periodFrom : `${meta.periodFrom} 至 ${meta.periodTo}`;
}

export function headerFooter(meta) {
  return {
    oddHeader: `&L${escapeHeaderText(meta.ownerName)}｜${escapeHeaderText(meta.invoiceNo)}&R公式核对·非会计凭证`,
    oddFooter: `&L${TEMPLATE_KEY} v${TEMPLATE_VERSION}｜${escapeHeaderText(meta.versionLabel)}&C第 &P / &N 页&R${escapeHeaderText(meta.issuedDate)}`,
  };
}

export function pageFor(areaLast, titleRows, titleCols = null) {
  const page = { ...PAGE_DEFAULTS, printArea: `A1:${areaLast}` };
  if (titleRows) page.printTitlesRow = titleRows;
  if (titleCols) page.printTitlesColumn = titleCols;
  return page;
}

export function addTitle(sheet, lastCol, title) {
  sheet.merges.push({ range: `A1:${colLetter(lastCol)}1`, style: STYLE.TITLE });
  sheet.rows.push({ index: 1, height: 30, cells: [textCell('A1', title, STYLE.TITLE, { align: 'left' })] });
}

export function labelValueCells(pairs) {
  return pairs.flatMap(([labelAddress, valueAddress, label, value]) => [
    textCell(labelAddress, label, STYLE.META_LABEL, { align: 'left' }),
    typeof value === 'number' ? { address: valueAddress, value, style: STYLE.META_VALUE, align: 'right', numFmt: '0' } : textCell(valueAddress, value, STYLE.META_VALUE, { align: 'left' }),
  ]);
}

export function detailMeta(meta, lastCol) {
  if (lastCol < 13) {
    return {
      rows: [
        labelValueCells([['A2', 'B2', '货主', meta.ownerName], ['D2', 'E2', '费用单号', meta.invoiceNo], ['G2', 'H2', '版本', meta.versionLabel]]),
        labelValueCells([['A3', 'B3', '口径', '冻结公开快照 · 公式仅核对'], ['D3', 'E3', '模板', `${TEMPLATE_KEY}@${TEMPLATE_VERSION}`]]),
      ],
      merges: ['B2:C2', 'E2:F2', 'H2:I2', 'B3:C3', 'E3:I3'],
    };
  }
  return {
    rows: [
      labelValueCells([['A2', 'B2', '货主', meta.ownerName], ['D2', 'E2', '费用单号', meta.invoiceNo], ['H2', 'I2', '计费期间', periodLabel(meta)], ['L2', 'M2', '版本', meta.versionLabel]]),
      labelValueCells([['A3', 'B3', '口径', '冻结公开快照 · 公式仅核对'], ['G3', 'H3', '模板', `${TEMPLATE_KEY}@${TEMPLATE_VERSION}`]]),
    ],
    merges: [],
  };
}
