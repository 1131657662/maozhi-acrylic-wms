#!/usr/bin/env node
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ExcelJS from 'exceljs';
import { TEMPLATE_FILE } from './lib/constants.mjs';
import { placeholderInvoice } from './lib/template-placeholder.mjs';
import { auditWorkbook } from './lib/verify-workbook.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const TEMPLATE = path.resolve(HERE, '../../docs/references/billing-templates/templates', TEMPLATE_FILE);

async function scanPlaceholders() {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(TEMPLATE);
  let placeholderCells = 0; let nonzeroNumericInputs = [];
  for (const ws of wb.worksheets) ws.eachRow({ includeEmpty: false }, (row) => row.eachCell({ includeEmpty: false }, (cell) => {
    if (cell.type === ExcelJS.ValueType.Formula) return;
    if (typeof cell.value === 'string' && cell.value.includes('{{')) placeholderCells += 1;
    if (typeof cell.value === 'number' && ![0, 1, 2].includes(cell.value)) nonzeroNumericInputs.push(`${ws.name}!${cell.address}=${cell.value}`);
  }));
  return { placeholderCells, nonzeroFeeLikeNumericInputs: nonzeroNumericInputs };
}

async function main() {
  const frozen = placeholderInvoice();
  const audit = await auditWorkbook({ frozen, workbookPath: TEMPLATE, mode: 'generated', expectedCache: 'export', templateMode: true });
  const placeholders = await scanPlaceholders();
  const pass = audit.pass && placeholders.placeholderCells > 0 && placeholders.nonzeroFeeLikeNumericInputs.length === 0;
  const summary = { asset: 'docs/references/billing-templates/templates/' + TEMPLATE_FILE, pass, sha256: audit.sha256, bytes: audit.bytes, placeholderCells: placeholders.placeholderCells, nonzeroFeeLikeNumericInputs: placeholders.nonzeroFeeLikeNumericInputs, formulaCount: audit.formulaAudit.actualCount, formulaCacheMismatches: audit.formulaAudit.mismatches.length, pageErrors: audit.pageAudit.errors.length, formatErrors: audit.formatErrors.length, fullCalcOnLoad: audit.rawWorkbook.fullCalcOnLoad, audit };
  if (process.argv.includes('--out')) {
    const i = process.argv.indexOf('--out'); const out = path.resolve(process.argv[i + 1]);
    await fs.mkdir(path.dirname(out), { recursive: true }); await fs.writeFile(out, JSON.stringify(summary, null, 2) + '\n', 'utf8');
  }
  process.stdout.write(JSON.stringify({ ...summary, audit: undefined }, null, 2) + '\n');
  process.exitCode = pass ? 0 : 1;
}

main().catch((error) => { process.stderr.write(`${error.stack || error.message}\n`); process.exitCode = 2; });
