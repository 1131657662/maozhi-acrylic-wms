#!/usr/bin/env node
import fs from 'node:fs/promises';
import path from 'node:path';
import { auditWorkbook } from './lib/verify-workbook.mjs';

function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i += 1) {
    if (!argv[i].startsWith('--')) throw new Error(`无法识别参数 ${argv[i]}`);
    if (argv[i] === '--expect-detection') args.expectDetection = true;
    else { args[argv[i].slice(2)] = argv[i + 1]; i += 1; }
  }
  if (!args.input || !args.workbook || (!args.mode && !args.expectDetection)) throw new Error('需要 --input --workbook --mode generated|recalculated（或 --expect-detection --recalculated）');
  return args;
}

async function readFrozen(file) {
  return JSON.parse((await fs.readFile(file, 'utf8')).replace(/^\uFEFF/, ''));
}

function compact(result) {
  const f = result.formulaAudit;
  return {
    workbook: result.workbook, mode: result.mode, expectedCache: result.expectedCache, pass: result.pass, sha256: result.sha256, bytes: result.bytes,
    actualSheetOrder: result.actualSheetOrder, formulaCount: f.actualCount, expectedFormulaCount: f.expectedCount,
    missingFormulaCells: f.missingFormulaCells.length, unexpectedFormulaCells: f.unexpectedFormulaCells.length,
    missingCaches: f.missingCaches.length, nonNumericCaches: f.nonNumericCaches.length, sentinelCaches: f.sentinelCacheCount, cacheMismatches: f.mismatches.length,
    formulaTextMismatches: f.formulaTextMismatches.length, policyViolations: f.policyViolations.length,
    pageErrors: result.mode === 'generated' ? result.pageAudit.errors.length : 0,
    roundtripMetadataDiffs: result.mode === 'recalculated' ? result.pageAudit.errors.length : 0,
    formatErrors: result.formatErrors.length, fullCalcOnLoad: result.rawWorkbook.fullCalcOnLoad,
    structuralClean: result.structuralClean, cacheClean: result.cacheClean,
  };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const frozen = await readFrozen(args.input);
  if (args.expectDetection) {
    const generated = await auditWorkbook({ frozen, workbookPath: args.workbook, mode: 'generated', expectedCache: 'export' });
    const recalculated = await auditWorkbook({ frozen, workbookPath: args.recalculated, mode: 'recalculated' });
    const detected = generated.cacheClean && generated.formulaAudit.mismatches.length === 0 &&
      recalculated.formulaAudit.mismatches.length > 0 && recalculated.formulaAudit.missingFormulaCells.length === 0 &&
      recalculated.formulaAudit.missingCaches.length === 0 && recalculated.formulaAudit.nonNumericCaches.length === 0;
    const report = {
      mode: 'expect-detection', pass: detected, negativeControlDetected: detected,
      generated: generated, recalculated,
      summary: { generatedCacheMismatches: generated.formulaAudit.mismatches.length, generatedFormulaTextMismatches: generated.formulaAudit.formulaTextMismatches.length, recalculatedCacheMismatches: recalculated.formulaAudit.mismatches.length, recalculatedMismatchCells: recalculated.formulaAudit.mismatches.map((x) => x.cell) },
    };
    if (args.out) { await fs.mkdir(path.dirname(path.resolve(args.out)), { recursive: true }); await fs.writeFile(args.out, JSON.stringify(report, null, 2) + '\n', 'utf8'); }
    process.stdout.write(JSON.stringify(report.summary, null, 2) + '\n');
    process.exitCode = detected ? 0 : 1;
    return;
  }
  const result = await auditWorkbook({ frozen, workbookPath: args.workbook, mode: args.mode, expectedCache: args['expected-cache'] || 'export' });
  if (args.out) { await fs.mkdir(path.dirname(path.resolve(args.out)), { recursive: true }); await fs.writeFile(args.out, JSON.stringify(result, null, 2) + '\n', 'utf8'); }
  process.stdout.write(JSON.stringify(compact(result), null, 2) + '\n');
  process.exitCode = result.pass ? 0 : 1;
}

main().catch((error) => { process.stderr.write(`${error.message}\n`); process.exitCode = 2; });
