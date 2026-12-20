#!/usr/bin/env node
import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateFrozenInvoice, buildRenderPlan, SCHEMA_VERSION } from './lib/template-engine.mjs';
import { formulaPolicyViolations } from './lib/formula-policy.mjs';
import { placeholderInvoice } from './lib/template-placeholder.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../..');
const DIR = path.join(ROOT, 'docs/references/billing-templates');
const sha = async (file) => createHash('sha256').update(await fs.readFile(file)).digest('hex');

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

async function main() {
  const index = JSON.parse(await fs.readFile(path.join(DIR, 'manifest.json'), 'utf8'));
  assert(index.active && index.versions.length >= 1, 'manifest index inactive');
  const checked = [];
  for (const entry of index.versions) {
    const file = path.join(DIR, entry.manifest);
    const manifestSha = await sha(file); const manifest = JSON.parse(await fs.readFile(file, 'utf8'));
    assert(manifestSha === entry.manifestSha256, 'manifest sha mismatch');
    assert(manifest.templateKey === entry.templateKey && manifest.templateVersion === entry.templateVersion, 'key/version mismatch');
    const template = path.join(DIR, manifest.templateFile.path);
    const templateSha = await sha(template); const templateBytes = (await fs.stat(template)).size;
    assert(templateSha === manifest.templateFile.sha256 && templateBytes === manifest.templateFile.bytes, 'template hash/size mismatch');
    assert(manifest.provenance.sourceStyles.every((s) => /^[0-9a-f]{64}$/.test(s.sha256)), 'source hash malformed');
    assert(manifest.provenance.copiedOriginalBytes === false, 'original bytes copy declaration');
    const fixtures = {};
    for (const [name, declared] of Object.entries(manifest.fixtures.cases)) {
      const fixturePath = path.join(DIR, 'fixtures', name); const fixture = JSON.parse(await fs.readFile(fixturePath, 'utf8'));
      if (manifest.frozenInput.schemaVersion === SCHEMA_VERSION) validateFrozenInvoice(fixture);
      assert((await sha(fixturePath)) === declared.sha256, `${name}: file hash mismatch`);
      assert(fixture.snapshotSha256 === declared.snapshotSha256, `${name}: snapshot hash mismatch`);
      fixtures[name] = { sha256Valid: true, snapshotValid: true, snapshotSha256: fixture.snapshotSha256, engineValidated: manifest.frozenInput.schemaVersion === SCHEMA_VERSION };
    }
    const templatePlan = buildRenderPlan(placeholderInvoice(), { templateMode: true });
    const violations = templatePlan.formulas.flatMap((f) => formulaPolicyViolations(f.formula).map((v) => `${f.cell}:${v}`));
    assert(violations.length === 0, `template formula policy violation: ${violations[0]}`);
    checked.push({ templateKey: entry.templateKey, templateVersion: entry.templateVersion, status: entry.status, manifestSha256: manifestSha, templateSha256: templateSha, templateBytes, currentEngineTemplateFormulaCount: templatePlan.formulas.length, currentTemplateFormulaPolicyViolations: violations.length, fixtures });
  }
  const result = { pass: true, checked };
  if (process.argv.includes('--out')) {
    const out = path.resolve(process.argv[process.argv.indexOf('--out') + 1]);
    await fs.mkdir(path.dirname(out), { recursive: true }); await fs.writeFile(out, JSON.stringify(result, null, 2) + '\n', 'utf8');
  }
  process.stdout.write(JSON.stringify(result, null, 2) + '\n');
}

main().catch((error) => { process.stderr.write(`${error.message}\n`); process.exitCode = 1; });
