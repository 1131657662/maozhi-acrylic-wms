#!/usr/bin/env node
import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { TEMPLATE_FILE } from './lib/constants.mjs';
import { buildRenderPlan } from './lib/render-plan.mjs';
import { renderPlanToWorkbook, workbookToBuffer } from './lib/render-workbook.mjs';
import { placeholderInvoice } from './lib/template-placeholder.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../..');
const OUT = path.join(ROOT, 'docs/references/billing-templates/templates', TEMPLATE_FILE);

export async function buildControlledTemplate() {
  const plan = buildRenderPlan(placeholderInvoice(), { templateMode: true });
  const workbook = renderPlanToWorkbook(plan, { cacheMode: 'export' });
  const buffer = await workbookToBuffer(workbook);
  await fs.mkdir(path.dirname(OUT), { recursive: true });
  await fs.writeFile(OUT, buffer);
  return { output: path.relative(ROOT, OUT).replace(/\\/g, '/'), bytes: buffer.length, sha256: createHash('sha256').update(buffer).digest('hex'), formulaCount: plan.formulas.length, sheets: plan.sheets.map((s) => s.name) };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  buildControlledTemplate().then((summary) => process.stdout.write(JSON.stringify(summary, null, 2) + '\n')).catch((error) => { process.stderr.write(`${error.stack || error.message}\n`); process.exitCode = 1; });
}
