import { SCHEMA_VERSION, TEMPLATE_KEY, TEMPLATE_VERSION } from './constants.mjs';
import { assertSnapshotHash } from './canonical.mjs';
import { evaluateInvoice } from './evaluate-invoice.mjs';
import { addFormulaMetadata } from './plan-utils.mjs';
import { buildHandlingSheet } from './plan-handling.mjs';
import { buildContainerSheet } from './plan-container.mjs';
import { buildModelStorageSheet } from './plan-model-storage.mjs';
import { buildPackageSheet } from './plan-package.mjs';
import { buildStorageSheet } from './plan-storage.mjs';
import { buildSurchargeSheet } from './plan-surcharge.mjs';
import { buildSummaryPair } from './plan-summary.mjs';
import { validateShape } from './validate-invoice.mjs';

function collectPositions(frozen, storage, model, pkg, handling, surcharge, container) {
  return {
    groups: frozen.groups.map((_, index) => ({
      storage: storage.positions.groups[index].storage,
      modelStorage: model.positions.groups[index].modelStorage,
      storagePackage: pkg.positions.groups[index].storagePackage,
      handling: handling.positions.groups[index].handling,
      surcharge: surcharge.positions.groups[index].surcharge,
      containerFee: container.positions.groups[index].containerFee,
    })),
  };
}

export function buildRenderPlan(frozen, options = {}) {
  const { templateMode = false } = options;
  if (!templateMode) {
    validateShape(frozen);
    assertSnapshotHash(frozen);
  }
  const evaluation = evaluateInvoice(frozen);
  const storage = buildStorageSheet(frozen, evaluation);
  const model = buildModelStorageSheet(frozen, evaluation);
  const pkg = buildPackageSheet(frozen, evaluation);
  const handling = buildHandlingSheet(frozen, evaluation);
  const surcharge = buildSurchargeSheet(frozen, evaluation);
  const container = buildContainerSheet(frozen, evaluation);
  const positions = collectPositions(frozen, storage, model, pkg, handling, surcharge, container);
  const summary = buildSummaryPair(frozen, positions);
  const plan = {
    schemaVersion: SCHEMA_VERSION, templateKey: TEMPLATE_KEY, templateVersion: TEMPLATE_VERSION,
    templateMode, snapshotSha256: frozen.snapshotSha256 ?? null, meta: frozen.meta,
    sheets: [...summary.sheets, storage.sheet, model.sheet, pkg.sheet, handling.sheet, surcharge.sheet, container.sheet],
    formulas: [], positions, monthlyTotalsRow: summary.monthlyTotalsRow,
  };
  plan.sheets.forEach((sheet) => addFormulaMetadata(plan, sheet));
  return plan;
}

export function compactFormulaMap(plan) {
  return {
    templateKey: plan.templateKey, templateVersion: plan.templateVersion, snapshotSha256: plan.snapshotSha256,
    formulaCount: plan.formulas.length, formulas: plan.formulas,
  };
}
