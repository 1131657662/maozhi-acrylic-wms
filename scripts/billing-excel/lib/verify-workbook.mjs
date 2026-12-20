import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import ExcelJS from 'exceljs';
import JSZip from 'jszip';
import { STALE_SENTINEL, FMT } from './constants.mjs';
import { formulaPolicyViolations } from './formula-policy.mjs';
import { buildRenderPlan } from './render-plan.mjs';

function scaleFromFormat(numFmt) {
  if (numFmt === FMT.INTEGER) return 0;
  if (numFmt === FMT.TONNES) return 4;
  if (numFmt === FMT.RAW10) return 10;
  if (numFmt === FMT.PRICE6) return 6;
  return 2;
}

function normalizeRange(value) {
  if (!value) return '';
  let text = Array.isArray(value) ? value.join(',') : String(value);
  text = text.replace(/^=/, '').replace(/\$/g, '').replace(/'/g, '');
  if (text.includes('!')) text = text.slice(text.lastIndexOf('!') + 1);
  return text.trim();
}

async function rawWorkbookInfo(buffer) {
  const zip = await JSZip.loadAsync(buffer);
  const xml = await zip.file('xl/workbook.xml').async('string');
  const calc = /<calcPr[^>]*\/>/.exec(xml);
  return { calcPr: calc ? calc[0] : null, fullCalcOnLoad: !!calc && /fullCalcOnLoad="1"/.test(calc[0]) };
}

function readActualFormulas(wb) {
  const map = new Map();
  for (const ws of wb.worksheets) {
    ws.eachRow({ includeEmpty: false }, (row) => row.eachCell({ includeEmpty: false }, (cell) => {
      if (cell.formula || cell.type === ExcelJS.ValueType.Formula) {
        map.set(`${ws.name}!${cell.address}`, { formula: String(cell.formula || '').replace(/^=/, ''), result: cell.result, numFmt: cell.numFmt });
      }
    }));
  }
  return map;
}

function compareFormulas(plan, actual, mode, expectedCache) {
  const expected = new Map(plan.formulas.map((f) => [`${f.sheet}!${f.cell}`, f]));
  const missing = [...expected.keys()].filter((key) => !actual.has(key));
  const extra = [...actual.keys()].filter((key) => !expected.has(key));
  const missingCaches = []; const nonNumericCaches = []; const mismatches = []; const textMismatches = []; const policy = [];
  let sentinelCacheCount = 0;
  for (const [key, want] of expected) {
    const got = actual.get(key); if (!got) continue;
    const result = got.result;
    if (result === undefined || result === null) missingCaches.push(key);
    if (typeof result !== 'number' || !Number.isFinite(result)) nonNumericCaches.push(key);
    for (const violation of formulaPolicyViolations(got.formula)) policy.push({ cell: key, violation });
    if (result === STALE_SENTINEL) sentinelCacheCount += 1;
    if (mode === 'generated' && got.formula !== want.formula.replace(/^=/, '')) textMismatches.push({ cell: key, expected: want.formula, actual: `=${got.formula}` });
    const scale = scaleFromFormat(want.numFmt);
    const requestedStale = mode === 'generated' && expectedCache === 'stale';
    const ok = requestedStale ? result === STALE_SENTINEL : typeof result === 'number' && Number.isFinite(result) && result.toFixed(scale) === want.expected;
    if (!ok) mismatches.push({ cell: key, formula: got.formula, expected: requestedStale ? String(STALE_SENTINEL) : want.expected, actual: result });
  }
  return { expectedCount: expected.size, actualCount: actual.size, missingFormulaCells: missing, unexpectedFormulaCells: extra, missingCaches, nonNumericCaches, mismatches, formulaTextMismatches: textMismatches, policyViolations: policy, sentinelCacheCount };
}

function pageSheetAudit(planSheet, ws) {
  const errors = [];
  const ps = ws.pageSetup;
  const p = planSheet.page;
  for (const key of ['orientation', 'paperSize', 'fitToWidth', 'fitToHeight']) if (ps[key] !== p[key]) errors.push(`${planSheet.name}: ${key} ${ps[key]} != ${p[key]}`);
  if (ps.horizontalCentered !== true) errors.push(`${planSheet.name}: horizontalCentered`);
  if (normalizeRange(ps.printArea) !== normalizeRange(p.printArea)) errors.push(`${planSheet.name}: printArea ${ps.printArea} != ${p.printArea}`);
  if (normalizeRange(ps.printTitlesRow) !== normalizeRange(p.printTitlesRow)) errors.push(`${planSheet.name}: printTitlesRow ${ps.printTitlesRow} != ${p.printTitlesRow}`);
  if (normalizeRange(ps.printTitlesColumn) !== normalizeRange(p.printTitlesColumn)) errors.push(`${planSheet.name}: printTitlesColumn ${ps.printTitlesColumn} != ${p.printTitlesColumn}`);
  const actualMerges = (ws.model.merges || []).map(normalizeRange).sort();
  const expectedMerges = planSheet.merges.map((m) => normalizeRange(m.range)).sort();
  if (JSON.stringify(actualMerges) !== JSON.stringify(expectedMerges)) errors.push(`${planSheet.name}: merges differ`);
  const actualWidths = ws.columns.slice(0, planSheet.columns.length).map((column) => column.width);
  planSheet.columns.forEach((column, i) => { if (Math.abs((actualWidths[i] ?? -1) - column.width) > 0.02) errors.push(`${planSheet.name}: width col ${i + 1} ${actualWidths[i]} != ${column.width}`); });
  const frozen = ws.views.find((view) => view.state === 'frozen');
  if (!frozen || frozen.ySplit !== planSheet.views.ySplit) errors.push(`${planSheet.name}: frozen ySplit`);
  if (planSheet.autoFilter) {
    const expected = `${planSheet.autoFilter.from}:${planSheet.autoFilter.to}`;
    if (normalizeRange(ws.autoFilter) !== expected) errors.push(`${planSheet.name}: autoFilter ${JSON.stringify(ws.autoFilter)} != ${expected}`);
  }
  for (let i = 1; i <= planSheet.columns.length; i += 1) ws.getColumn(i);
  return { errors, orientation: ps.orientation, paperSize: ps.paperSize, fitToWidth: ps.fitToWidth, fitToHeight: ps.fitToHeight, printArea: ps.printArea, printTitlesRow: ps.printTitlesRow, printTitlesColumn: ps.printTitlesColumn, frozen: frozen ? frozen.ySplit : null, merges: actualMerges.length };
}

function formatAudit(plan, wb) {
  const errors = [];
  for (const sheet of plan.sheets) {
    const ws = wb.getWorksheet(sheet.name); if (!ws) continue;
    for (const row of sheet.rows) for (const spec of row.cells) {
      if (!spec.numFmt) continue;
      if (ws.getCell(spec.address).numFmt !== spec.numFmt) errors.push(`${sheet.name}!${spec.address}: numFmt ${ws.getCell(spec.address).numFmt} != ${spec.numFmt}`);
    }
  }
  return errors.slice(0, 80);
}

export async function auditWorkbook({ frozen, workbookPath, mode, expectedCache = 'export', templateMode = false }) {
  const plan = buildRenderPlan(frozen, { templateMode });
  const buffer = await fs.readFile(workbookPath);
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buffer);
  const actualNames = wb.worksheets.map((ws) => ws.name);
  const actualFormulas = readActualFormulas(wb);
  const formulas = compareFormulas(plan, actualFormulas, mode, expectedCache);
  const pages = {};
  for (const planSheet of plan.sheets) {
    const ws = wb.getWorksheet(planSheet.name);
    pages[planSheet.name] = ws ? pageSheetAudit(planSheet, ws) : { errors: [`missing sheet ${planSheet.name}`] };
  }
  const pageErrors = Object.values(pages).flatMap((p) => p.errors);
  const formatErrors = formatAudit(plan, wb);
  const raw = await rawWorkbookInfo(buffer);
  const sheetOrderMatches = JSON.stringify(actualNames) === JSON.stringify(plan.sheets.map((s) => s.name));
  const cacheClean = formulas.missingCaches.length === 0 && formulas.nonNumericCaches.length === 0 && formulas.mismatches.length === 0;
  const formulaSetMatches = formulas.missingFormulaCells.length === 0 && formulas.unexpectedFormulaCells.length === 0;
  const generatedLayoutClean = pageErrors.length === 0 && formatErrors.length === 0;
  const structuralClean = mode === 'generated'
    ? sheetOrderMatches && formulaSetMatches && generatedLayoutClean
    : sheetOrderMatches && formulaSetMatches;
  const exportGenerated = mode === 'generated' && expectedCache === 'export';
  const requestedStale = mode === 'generated' && expectedCache === 'stale';
  const pass = structuralClean && cacheClean && formulas.policyViolations.length === 0 && (!exportGenerated || formulas.formulaTextMismatches.length === 0) && (!requestedStale || cacheClean);
  return {
    workbook: workbookPath.replace(/\\/g, '/'), mode, expectedCache, bytes: buffer.length,
    sha256: createHash('sha256').update(buffer).digest('hex'), rawWorkbook: raw,
    actualSheetOrder: actualNames, sheetOrderMatches, formulaAudit: formulas, pageAudit: { pages, errors: pageErrors },
    formatErrors, layoutAudit: { generatedLayoutClean, note: mode === 'generated' ? 'must be clean for ExcelJS direct delivery' : 'informational only: LibreOffice roundtrip is not a deliverable and rewrites widths/print-area names/page flags' },
    structuralClean, cacheClean, pass,
  };
}
