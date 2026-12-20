import fs from 'node:fs/promises';
import path from 'node:path';
import { canonicalJson, computeSnapshotSha256 } from './canonical.mjs';
import { evaluateInvoice } from './evaluate-invoice.mjs';
import { renderPlanToWorkbook, workbookToBuffer } from './render-workbook.mjs';
import { buildRenderPlan, compactFormulaMap } from './render-plan.mjs';
import { validateFrozenInvoice as validateShapeOnly } from './validate-invoice.mjs';
import { assertSnapshotHash } from './canonical.mjs';
import { BillingTemplateError } from './errors.mjs';

export { canonicalJson, computeSnapshotSha256, buildRenderPlan, compactFormulaMap, BillingTemplateError };
export { TEMPLATE_KEY, TEMPLATE_VERSION, TEMPLATE_FILE, SCHEMA_VERSION } from './constants.mjs';

export function validateFrozenInvoice(frozen) {
  validateShapeOnly(frozen);
  assertSnapshotHash(frozen);
  evaluateInvoice(frozen);
  return frozen;
}

export function renderWorkbook(frozen, options = {}) {
  validateFrozenInvoice(frozen);
  const plan = buildRenderPlan(frozen);
  const workbook = renderPlanToWorkbook(plan, { cacheMode: options.cacheMode || 'export', injectFault: options.injectFault || null });
  return { workbook, plan };
}

export async function generateWorkbookBuffer(frozen, options = {}) {
  const { workbook, plan } = renderWorkbook(frozen, options);
  return { buffer: await workbookToBuffer(workbook), plan, fileName: `${frozen.meta.invoiceNo}-${frozen.meta.versionLabel}.xlsx` };
}

export async function writeGeneratedWorkbook(frozen, outPath, options = {}) {
  const { workbook, plan } = renderWorkbook(frozen, options);
  await fs.mkdir(path.dirname(path.resolve(outPath)), { recursive: true });
  await workbook.xlsx.writeFile(outPath);
  return plan;
}
