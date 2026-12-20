#!/usr/bin/env node
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { computeSnapshotSha256 } from './lib/canonical.mjs';
import { formulaPolicyViolations } from './lib/formula-policy.mjs';
import { validateFrozenInvoice } from './lib/template-engine.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const DIR = path.resolve(HERE, '../../docs/references/billing-templates/fixtures');
const clone = (value) => JSON.parse(JSON.stringify(value));

function expectCode(name, value, code) {
  try { validateFrozenInvoice(value); return { name, expected: code, actual: 'NO_ERROR', pass: false }; }
  catch (error) { return { name, expected: code, actual: error.code || error.name, pass: error.code === code }; }
}

async function main() {
  const valid = [];
  for (const name of ['standard-p2-quarter-v1.1.json', 'compact-p0-correction-v1.1.json', 'compact-p1-two-warehouse-v1.1.json']) {
    const fixture = JSON.parse(await fs.readFile(path.join(DIR, name), 'utf8'));
    validateFrozenInvoice(fixture); valid.push(name);
  }
  const base = JSON.parse(await fs.readFile(path.join(DIR, 'standard-p2-quarter-v1.1.json'), 'utf8'));
  const unknown = clone(base); unknown.groups[0].internalRemark = 'INTERNAL_ONLY_SENTINEL';
  const staleHash = clone(base); staleHash.groups[0].storage.rows[0].amount = '0.01';
  const amountTamper = clone(staleHash); amountTamper.snapshotSha256 = computeSnapshotSha256(amountTamper);
  const binding = clone(base); binding.meta.templateVersion = '9.9.9'; binding.snapshotSha256 = computeSnapshotSha256(binding);
  const wrongMode = clone(base); wrongMode.groups[0].storageMode = 'package'; wrongMode.snapshotSha256 = computeSnapshotSha256(wrongMode);
  const cases = [
    expectCode('unknown internal field is rejected', unknown, 'UNKNOWN_FIELD'),
    expectCode('stale snapshot hash is rejected', staleHash, 'SNAPSHOT_HASH_MISMATCH'),
    expectCode('row amount differing from formula/frozen identity is rejected even with recomputed hash', amountTamper, 'FROZEN_MISMATCH'),
    expectCode('wrong template version binding is rejected', binding, 'TEMPLATE_BINDING'),
    expectCode('tonnage rental rows in a package month are rejected', wrongMode, 'ALGORITHM_ROWS'),
  ];
  const policyChecks = [
    { formula: '=ROUND(N6*O6,2)', allowed: formulaPolicyViolations('=ROUND(N6*O6,2)').length === 0 },
    { formula: '=ROUND(N6*O6*13,2)', rejected: formulaPolicyViolations('=ROUND(N6*O6*13,2)').length > 0 },
    { formula: '=VLOOKUP(A1,B:C,2,FALSE)', rejected: formulaPolicyViolations('=VLOOKUP(A1,B:C,2,FALSE)').length > 0 },
  ];
  const pass = cases.every((item) => item.pass) && policyChecks.every((item) => item.allowed || item.rejected);
  const result = { pass, validFixturesChecked: [...new Set(valid)], negativeInputChecks: cases, formulaPolicyChecks: policyChecks };
  if (process.argv.includes('--out')) { const out = path.resolve(process.argv[process.argv.indexOf('--out') + 1]); await fs.mkdir(path.dirname(out), { recursive: true }); await fs.writeFile(out, JSON.stringify(result, null, 2) + '\n', 'utf8'); }
  process.stdout.write(JSON.stringify(result, null, 2) + '\n'); process.exitCode = pass ? 0 : 1;
}

main().catch((error) => { process.stderr.write(`${error.stack || error.message}\n`); process.exitCode = 2; });
