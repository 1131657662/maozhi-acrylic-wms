#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../..');
const EVIDENCE_REL = '.local/evidence/billing-excel-r2/evidence';
const EVIDENCE = path.resolve(ROOT, EVIDENCE_REL);
const args = {};
for (let i = 2; i < process.argv.length; i += 1) {
  const key = process.argv[i].slice(2);
  if (process.argv[i] === '--input-guards') args[key] = true;
  else { args[key] = process.argv[i + 1]; i += 1; }
}
if (!args.soffice || !args['profile-dir']) throw new Error('需要 --soffice 与 --profile-dir（严格 profile）');
const WORK = path.resolve(args.workdir || '.local/evidence/billing-excel-r2/final');
const CASES = ['standard-p2-quarter-v1.1', 'compact-p0-correction-v1.1', 'compact-p1-two-warehouse-v1.1'];
const commands = [];
const portable = (value) => JSON.parse(JSON.stringify(value).replaceAll(ROOT, '<repo>').replaceAll(ROOT.replace(/\\/g, '\\\\'), '<repo>'));

function run(name, script, scriptArgs) {
  const started = Date.now();
  const result = spawnSync(process.execPath, [path.join(HERE, script), ...scriptArgs], { cwd: ROOT, encoding: 'utf8', timeout: 240000 });
  const entry = { step: name, tool: 'node', script: `scripts/billing-excel/${script}`, arguments: portable(scriptArgs), exitCode: result.status, durationMs: Date.now() - started };
  commands.push(entry);
  process.stdout.write(`[${name}] exit=${result.status} ms=${entry.durationMs}\n`);
  if (result.status !== 0) throw new Error(`${name} failed exit=${result.status}\n${result.stdout}\n${result.stderr}`);
  return result;
}

const readJson = async (file) => JSON.parse(await fs.readFile(file, 'utf8'));
const fixturePath = (name) => path.join(ROOT, 'docs/references/billing-templates/fixtures', `${name}.json`);

async function main() {
  await fs.rm(WORK, { recursive: true, force: true });
  for (const dir of ['generated', 'recalculated', 'audits', 'plans', 'strict-logs']) await fs.mkdir(path.join(WORK, dir), { recursive: true });
  await fs.mkdir(EVIDENCE, { recursive: true });
  run('validate-template-asset', 'validate-template-asset.mjs', ['--out', path.join(EVIDENCE, 'template-audit.json')]);
  run('validate-manifest', 'validate-manifest.mjs', ['--out', path.join(EVIDENCE, 'manifest-audit.json')]);
  if (args['input-guards']) run('fixture-input-guards', 'test-input-guards.mjs', ['--out', path.join(EVIDENCE, 'input-guards.json')]);
  const cases = [];
  const strictLogs = [];
  for (const name of CASES) {
    for (const cacheMode of ['export', 'stale']) {
      const stem = `${name}__${cacheMode}`;
      const generated = path.join(WORK, 'generated', `${stem}.xlsx`); const recalculated = path.join(WORK, 'recalculated', `${stem}.xlsx`);
      run(`generate-${stem}`, 'generate-billing-workbook.mjs', ['--input', fixturePath(name), '--out', generated, '--plan-out', path.join(WORK, 'plans', `${stem}.formulas.json`), '--cache', cacheMode]);
      const genAuditPath = path.join(WORK, 'audits', `${stem}.generated.json`);
      run(`audit-generated-${stem}`, 'validate-billing-workbook.mjs', ['--input', fixturePath(name), '--workbook', generated, '--mode', 'generated', '--expected-cache', cacheMode, '--out', genAuditPath]);
      const strictJson = path.join(WORK, 'strict-logs', `${stem}.json`);
      run(`strict-recalc-${stem}`, 'strict-recalc.mjs', ['--soffice', path.resolve(args.soffice), '--profile-dir', path.resolve(args['profile-dir']), '--input', generated, '--outdir', path.join(WORK, 'recalculated'), '--out-json', strictJson]);
      const recAuditPath = path.join(WORK, 'audits', `${stem}.recalculated.json`);
      run(`audit-recalculated-${stem}`, 'validate-billing-workbook.mjs', ['--input', fixturePath(name), '--workbook', recalculated, '--mode', 'recalculated', '--out', recAuditPath]);
      const gen = await readJson(genAuditPath); const rec = await readJson(recAuditPath); const strict = portable(await readJson(strictJson));
      strictLogs.push(strict);
      cases.push({
        case: name, cacheMode, generated: { sha256: gen.sha256, bytes: gen.bytes, pass: gen.pass, fullCalcOnLoad: gen.rawWorkbook.fullCalcOnLoad, formulaCount: gen.formulaAudit.actualCount, sentinelCaches: gen.formulaAudit.sentinelCacheCount, cacheMismatches: gen.formulaAudit.mismatches.length, missingCaches: gen.formulaAudit.missingCaches.length, nonNumericCaches: gen.formulaAudit.nonNumericCaches.length, pageErrors: gen.pageAudit.errors.length, formatErrors: gen.formatErrors.length },
        recalculated: { sha256: rec.sha256, bytes: rec.bytes, pass: rec.pass, formulaCount: rec.formulaAudit.actualCount, sentinelCaches: rec.formulaAudit.sentinelCacheCount, cacheMismatches: rec.formulaAudit.mismatches.length, missingCaches: rec.formulaAudit.missingCaches.length, nonNumericCaches: rec.formulaAudit.nonNumericCaches.length, roundtripMetadataDiffsInformational: rec.pageAudit.errors.length },
        strictRecalc: { toolVersion: strict.toolVersion, exitCode: strict.exitCode, outputExists: strict.outputExists, inputUnchanged: strict.inputUnchanged, inputSha256: strict.inputSha256Before, outputSha256: strict.outputSha256 },
      });
    }
  }
  const mutantStem = 'standard-p2-quarter-v1.1__export__mutant';
  const mutant = path.join(WORK, 'generated', `${mutantStem}.xlsx`); const mutantRecalc = path.join(WORK, 'recalculated', `${mutantStem}.xlsx`);
  run('generate-negative-mutant', 'generate-billing-workbook.mjs', ['--input', fixturePath('standard-p2-quarter-v1.1'), '--out', mutant, '--cache', 'export', '--fault', 'storage-last-amount']);
  const mutantStrictJson = path.join(WORK, 'strict-logs', `${mutantStem}.json`);
  run('strict-recalc-negative-mutant', 'strict-recalc.mjs', ['--soffice', path.resolve(args.soffice), '--profile-dir', path.resolve(args['profile-dir']), '--input', mutant, '--outdir', path.join(WORK, 'recalculated'), '--out-json', mutantStrictJson]);
  strictLogs.push(portable(await readJson(mutantStrictJson)));
  run('audit-negative-control', 'validate-billing-workbook.mjs', ['--input', fixturePath('standard-p2-quarter-v1.1'), '--workbook', mutant, '--recalculated', mutantRecalc, '--expect-detection', '--out', path.join(EVIDENCE, 'negative-control.json')]);
  const negative = await readJson(path.join(EVIDENCE, 'negative-control.json'));
  const sum = (section, key) => cases.reduce((total, item) => total + item[section][key], 0);
  const summary = {
    schemaVersion: 'billing-excel-evidence@1.1.0', generatedAt: new Date().toISOString(), notice: 'Reference implementation evidence for controlled template v1.1.0; synthetic data only; independent review/product acceptance not claimed.',
    cases, aggregate: {
      cases: cases.length, uniqueFormulaCellsPerFixture: Object.fromEntries(CASES.map((name) => [name, cases.find((item) => item.case === name && item.cacheMode === 'export').generated.formulaCount])),
      generatedFormulaComparisons: sum('generated', 'formulaCount'), generatedCacheMismatches: sum('generated', 'cacheMismatches'), generatedSentinelCaches: sum('generated', 'sentinelCaches'), generatedPageErrors: sum('generated', 'pageErrors'), generatedFormatErrors: sum('generated', 'formatErrors'),
      recalculatedFormulaComparisons: sum('recalculated', 'formulaCount'), recalculatedCacheMismatches: sum('recalculated', 'cacheMismatches'), recalculatedSentinelCaches: sum('recalculated', 'sentinelCaches'), recalculatedMissingCaches: sum('recalculated', 'missingCaches'), recalculatedNonNumericCaches: sum('recalculated', 'nonNumericCaches'),
      roundtripMetadataDiffsInformational: sum('recalculated', 'roundtripMetadataDiffsInformational'),
    },
    negativeControl: { pass: negative.pass, detected: negative.negativeControlDetected, generatedCacheMismatches: negative.generated.formulaAudit.mismatches.length, generatedFormulaTextMismatches: negative.generated.formulaAudit.formulaTextMismatches.length, generatedPolicyViolations: negative.generated.formulaAudit.policyViolations.length, recalculatedCacheMismatches: negative.recalculated.formulaAudit.mismatches.length, mismatchCells: negative.recalculated.formulaAudit.mismatches.map((x) => x.cell) },
  };
  await fs.writeFile(path.join(EVIDENCE, 'verification-summary.json'), JSON.stringify(portable(summary), null, 2) + '\n', 'utf8');
  await fs.writeFile(path.join(EVIDENCE, 'strict-recalc-log.json'), JSON.stringify(strictLogs, null, 2) + '\n', 'utf8');
  await fs.writeFile(path.join(EVIDENCE, 'command-log.json'), JSON.stringify(portable(commands), null, 2) + '\n', 'utf8');
  const excelPkg = await readJson(path.join(ROOT, 'node_modules/exceljs/package.json'));
  const environment = {
    capturedAt: new Date().toISOString(), node: process.version, platform: process.platform, osRelease: os.release(), exceljs: excelPkg.version, templateKey: 'billing-check-standard-monthly', templateVersion: '1.1.0',
    realRecalc: { engine: strictLogs[0].toolVersion, strictProfile: { OOXMLRecalcMode: 0, ODFRecalcMode: 0 }, isolation: 'dedicated profile passed via -env:UserInstallation; not global user profile' },
    microsoftExcel: 'Not installed/verified in this environment. User accepted LibreOffice 26.8.3.1 strict profile for this batch; Excel may be supplemented later and is not claimed here.',
    scope: 'ExcelJS direct output is the deliverable; LO roundtrip copies are test-only and may rewrite metadata/width representation. Not API/DB/UI/B9/product acceptance.',
  };
  await fs.writeFile(path.join(EVIDENCE, 'environment.json'), JSON.stringify(environment, null, 2) + '\n', 'utf8');
  process.stdout.write(JSON.stringify({ workdir: path.relative(ROOT, WORK).replace(/\\/g, '/'), aggregate: summary.aggregate, negativeControl: summary.negativeControl, evidence: EVIDENCE_REL }, null, 2) + '\n');
}

main().catch((error) => { process.stderr.write(`${error.stack || error.message}\n`); process.exitCode = 1; });
