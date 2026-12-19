#!/usr/bin/env node
import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { buildRenderPlan, compactFormulaMap, writeGeneratedWorkbook, BillingTemplateError } from './lib/template-engine.mjs';

function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i += 2) {
    const key = argv[i];
    if (!key.startsWith('--') || argv[i + 1] === undefined) throw new BillingTemplateError('CLI_ARGS', '参数必须成对使用 --name value');
    args[key.slice(2)] = argv[i + 1];
  }
  if (!args.input || !args.out) throw new BillingTemplateError('CLI_ARGS', '必须提供 --input 与 --out');
  if (args.cache && !['export', 'stale'].includes(args.cache)) throw new BillingTemplateError('CLI_ARGS', '--cache 只能为 export 或 stale');
  if (args.fault && args.fault !== 'storage-last-amount') throw new BillingTemplateError('CLI_ARGS', '仅支持受控负向注入 storage-last-amount');
  return args;
}

function faultOptions(plan, fault) {
  if (!fault) return null;
  const targets = plan.formulas.filter((item) => item.role === 'storage.raw_amount');
  if (!targets.length) throw new BillingTemplateError('FAULT_TARGET', '没有可用于负向控制的仓储原始金额公式');
  const last = targets.at(-1);
  return { cell: `${last.sheet}!${last.cell}`, delta: '0.01' };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const frozen = JSON.parse((await fs.readFile(args.input, 'utf8')).replace(/^\uFEFF/, ''));
  const cacheMode = args.cache || 'export';
  const planForFault = buildRenderPlan(frozen);
  const injectFault = faultOptions(planForFault, args.fault);
  const plan = await writeGeneratedWorkbook(frozen, args.out, { cacheMode, injectFault });
  if (args['plan-out']) {
    await fs.mkdir(path.dirname(path.resolve(args['plan-out'])), { recursive: true });
    await fs.writeFile(args['plan-out'], JSON.stringify(compactFormulaMap(plan), null, 2) + '\n', 'utf8');
  }
  const bytes = await fs.readFile(args.out);
  const summary = {
    output: path.resolve(args.out), cacheMode, fault: args.fault || null, formulaCount: plan.formulas.length,
    snapshotSha256: frozen.snapshotSha256, fileSha256: createHash('sha256').update(bytes).digest('hex'), bytes: bytes.length,
  };
  process.stdout.write(JSON.stringify(summary, null, 2) + '\n');
}

main().catch((error) => { process.stderr.write(`${error.message}\n`); process.exitCode = error instanceof BillingTemplateError ? 2 : 1; });
