#!/usr/bin/env node
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i += 2) {
    if (!argv[i].startsWith('--') || argv[i + 1] === undefined) throw new Error('参数必须成对使用 --name value');
    args[argv[i].slice(2)] = argv[i + 1];
  }
  for (const key of ['soffice', 'profile-dir', 'input', 'outdir']) if (!args[key]) throw new Error(`缺少 --${key}`);
  return args;
}

function sha256(file) {
  const hash = createHash('sha256'); hash.update(fs.readFileSync(file)); return hash.digest('hex');
}

function run(command, args, timeout = 120000) {
  const started = Date.now();
  const result = spawnSync(command, args, { encoding: 'utf8', timeout, windowsHide: true });
  return { exitCode: result.status, signal: result.signal, error: result.error ? String(result.error.message) : null, stdout: result.stdout || '', stderr: result.stderr || '', durationMs: Date.now() - started };
}

function assertStrictProfile(profileDir) {
  const registry = path.join(profileDir, 'user', 'registrymodifications.xcu');
  if (!fs.existsSync(registry)) throw new Error(`隔离 profile 不存在或未初始化：${registry}`);
  const xml = fs.readFileSync(registry, 'utf8');
  for (const name of ['OOXMLRecalcMode', 'ODFRecalcMode']) {
    const match = new RegExp(`oor:name="${name}"[\\s\\S]*?<value>(\\d+)</value>`).exec(xml);
    if (!match || match[1] !== '0') throw new Error(`隔离 profile 未设置 ${name}=0；拒绝把默认转换当重算证据`);
  }
}

function inspectVersion(soffice, profileDir) {
  const version = run(soffice, ['--headless', `-env:UserInstallation=${pathToFileURL(path.resolve(profileDir)).href}`, '--version'], 30000);
  const text = `${version.stdout}\n${version.stderr}`.trim();
  if (version.exitCode !== 0 || !/LibreOffice 26\.8\.3\.1\b/.test(text)) throw new Error(`严格验收要求 LibreOffice 26.8.3.1，实际：${text || version.error}`);
  return { text, exitCode: version.exitCode, durationMs: version.durationMs };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const soffice = path.resolve(args.soffice); const profileDir = path.resolve(args['profile-dir']);
  const input = path.resolve(args.input); const outdir = path.resolve(args.outdir);
  if (!fs.existsSync(soffice) || !fs.existsSync(input)) throw new Error('soffice 或输入工作簿不存在');
  assertStrictProfile(profileDir);
  const version = inspectVersion(soffice, profileDir);
  fs.mkdirSync(outdir, { recursive: true });
  const expectedOutput = path.join(outdir, path.basename(input));
  if (fs.existsSync(expectedOutput)) fs.rmSync(expectedOutput);
  const inputHashBefore = sha256(input);
  const commandArgs = [`-env:UserInstallation=${pathToFileURL(profileDir).href}`, '--headless', '--nologo', '--nodefault', '--norestore', '--nolockcheck', '--nofirststartwizard', '--convert-to', 'xlsx', '--outdir', outdir, input];
  const conversion = run(soffice, commandArgs, 180000);
  const inputHashAfter = sha256(input);
  const outputExists = fs.existsSync(expectedOutput);
  const ok = conversion.exitCode === 0 && outputExists && inputHashBefore === inputHashAfter;
  const summary = {
    passed: ok, toolVersion: version.text.split(/\r?\n/)[0], versionExitCode: version.exitCode,
    profileDir: path.relative(process.cwd(), profileDir).replace(/\\/g, '/'), strictSettings: { OOXMLRecalcMode: 0, ODFRecalcMode: 0 },
    input, inputSha256Before: inputHashBefore, inputSha256After: inputHashAfter, inputUnchanged: inputHashBefore === inputHashAfter,
    outdir, expectedOutput, outputExists, command: soffice, arguments: commandArgs, exitCode: conversion.exitCode, signal: conversion.signal,
    durationMs: conversion.durationMs, stdout: conversion.stdout, stderr: conversion.stderr, error: conversion.error,
  };
  if (ok) summary.outputSha256 = sha256(expectedOutput);
  if (args['out-json']) { fs.mkdirSync(path.dirname(path.resolve(args['out-json'])), { recursive: true }); fs.writeFileSync(path.resolve(args['out-json']), JSON.stringify(summary, null, 2) + '\n', 'utf8'); }
  process.stdout.write(JSON.stringify(summary, null, 2) + '\n');
  process.exitCode = ok ? 0 : 1;
}

main().catch((error) => { process.stderr.write(`${error.message}\n`); process.exitCode = 2; });
