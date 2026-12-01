/**
 * E2E 套件运行器：依次执行主套件与目录套件，**前一套件失败不短路**。
 *
 * 背景：`npm run test:e2e` 原为 `playwright test && playwright test -c ...`，主套件失败时
 * 目录套件根本不执行，合计数字会掩盖「目录套件未运行」。本脚本按顺序运行两套件，
 * 分别记录日志、JSON 报告、退出码与 passed/failed/skipped/flaky，任一失败则总退出码非 0。
 *
 * 产物（`.local/` 不进 Git）：
 * - 日志：`.local/e2e-artifacts/suites/<id>.log`（完整 stdout/stderr）
 * - 报告：主套件沿用配置自带 JSON reporter 的 `.local/e2e-artifacts/report.json`；
 *   目录套件用 `--add-reporter=json` 落到 `.local/e2e-artifacts/suites/catalog.json`
 * - 汇总：`.local/e2e-artifacts/suites/summary.json`（含每套件 exit code 与 passed/failed/skipped/flaky）
 *
 * 额外参数原样透传给两个套件，例如 `npm run test:e2e -- --list`。
 */
import { spawn } from 'node:child_process';
import {
  createWriteStream,
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
  type WriteStream,
} from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const REPOSITORY = fileURLToPath(new URL('../', import.meta.url));
const ARTIFACT_DIR = path.join(REPOSITORY, '.local', 'e2e-artifacts');
const SUITE_DIR = path.join(ARTIFACT_DIR, 'suites');
const RELATIVE_SUITE_DIR = '.local/e2e-artifacts/suites';

export interface SuiteCommand {
  id: string;
  label: string;
  command: string;
  args: string[];
  /**
   * 统计来源：
   * - `config`：配置文件已自带 JSON reporter（主套件写 `.local/e2e-artifacts/report.json`），不要再追加，
   *   否则两个 JSON reporter 会争同一路径、并顶掉台账约定的 report.json；
   * - `add`：配置文件没有 JSON reporter（目录套件），用 `--add-reporter=json` + 环境变量单独落盘。
   */
  json?: 'config' | 'add';
}

export interface SuiteStats {
  passed: number;
  failed: number;
  skipped: number;
  flaky: number;
}

export interface SuiteResult {
  id: string;
  label: string;
  commandLine: string;
  exitCode: number | null;
  signal: string | null;
  stats: SuiteStats | null;
  durationMs: number;
  logPath: string;
  reportPath: string;
  ok: boolean;
  error?: string;
}

interface RunOptions {
  suites: SuiteCommand[];
  extraArgs?: string[];
}

function defaultSuites(): SuiteCommand[] {
  const cli = path.join(REPOSITORY, 'node_modules', 'playwright', 'cli.js');
  if (!existsSync(cli)) throw new Error(`找不到 Playwright CLI（${cli}），请先 npm install`);
  return [
    { id: 'main', label: '主套件', command: process.execPath, args: [cli, 'test'], json: 'config' },
    {
      id: 'catalog',
      label: '目录套件',
      command: process.execPath,
      args: [cli, 'test', '-c', 'playwright.catalog.config.ts'],
      json: 'add',
    },
  ];
}

function readStats(reportFile: string, startedAtMs: number): SuiteStats | null {
  if (!existsSync(reportFile)) return null;
  // 只认本轮新写出的报告：避免把上一轮（尤其是 --list / 过滤跑）遗留的旧统计当成结果。
  // 文件系统 mtime 精度可能是秒级，留 2s 容差。
  try {
    if (statSync(reportFile).mtimeMs + 2000 < startedAtMs) return null;
  } catch {
    return null;
  }
  try {
    const report = JSON.parse(readFileSync(reportFile, 'utf8')) as { stats?: Record<string, number> };
    const stats = report.stats;
    if (!stats) return null;
    return {
      passed: stats.expected ?? 0,
      failed: stats.unexpected ?? 0,
      skipped: stats.skipped ?? 0,
      flaky: stats.flaky ?? 0,
    };
  } catch {
    return null;
  }
}

function spawnSuite(command: string, args: string[], logStream: WriteStream, extraEnv?: Record<string, string>) {
  return new Promise<{ code: number | null; signal: NodeJS.Signals | null }>((resolve, reject) => {
    const child = spawn(command, args, {
      cwd: REPOSITORY,
      env: extraEnv ? { ...process.env, ...extraEnv } : process.env,
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    });
    child.stdout.on('data', (chunk: Buffer) => {
      process.stdout.write(chunk);
      logStream.write(chunk);
    });
    child.stderr.on('data', (chunk: Buffer) => {
      process.stderr.write(chunk);
      logStream.write(chunk);
    });
    child.on('error', reject);
    child.on('close', (code, signal) => resolve({ code, signal }));
  });
}

function closeStream(stream: WriteStream) {
  return new Promise<void>((resolve) => stream.end(resolve));
}

async function runOne(suite: SuiteCommand, extraArgs: string[]): Promise<SuiteResult> {
  const statsMode = suite.json ?? 'add';
  const reportFile =
    statsMode === 'config' ? path.join(ARTIFACT_DIR, 'report.json') : path.join(SUITE_DIR, `${suite.id}.json`);
  const logFile = path.join(SUITE_DIR, `${suite.id}.log`);
  const reportPath =
    statsMode === 'config' ? '.local/e2e-artifacts/report.json' : `${RELATIVE_SUITE_DIR}/${suite.id}.json`;
  const startedAt = Date.now();
  rmSync(logFile, { force: true });
  // 主套件的 report.json 是台账约定的证据文件，不预删；靠 mtime 判定是否本轮新写。
  if (statsMode === 'add') rmSync(reportFile, { force: true });

  const args =
    statsMode === 'add' ? [...suite.args, ...extraArgs, '--add-reporter=json'] : [...suite.args, ...extraArgs];
  const extraEnv = statsMode === 'add' ? { PLAYWRIGHT_JSON_OUTPUT_FILE: reportFile } : undefined;
  const result: SuiteResult = {
    id: suite.id,
    label: suite.label,
    commandLine: [suite.command, ...args].join(' '),
    exitCode: null,
    signal: null,
    stats: null,
    durationMs: 0,
    logPath: `${RELATIVE_SUITE_DIR}/${suite.id}.log`,
    reportPath,
    ok: false,
  };

  const logStream = createWriteStream(logFile, { flags: 'w' });
  try {
    const outcome = await spawnSuite(suite.command, args, logStream, extraEnv);
    result.exitCode = outcome.code;
    result.signal = outcome.signal;
  } catch (error) {
    result.error = (error as Error).message;
  } finally {
    await closeStream(logStream);
    result.durationMs = Date.now() - startedAt;
    result.stats = readStats(reportFile, startedAt);
    result.ok = result.exitCode === 0 && !result.error && (result.stats?.failed ?? 0) === 0;
  }
  return result;
}

function statsText(stats: SuiteStats | null) {
  if (!stats) return 'passed=— failed=— skipped=— flaky=—（--list 或未生成报告）';
  return `passed=${stats.passed} failed=${stats.failed} skipped=${stats.skipped} flaky=${stats.flaky}`;
}

function seconds(ms: number) {
  return `${(ms / 1000).toFixed(1)}s`;
}

function printSuiteResult(result: SuiteResult) {
  const signal = result.signal ? ` signal=${result.signal}` : '';
  console.log(
    `\n[E2E] ${result.label} 结束：exit=${result.exitCode ?? 'none'}${signal} ${statsText(result.stats)} 用时=${seconds(result.durationMs)}`,
  );
  console.log(`[E2E] 日志：${result.logPath}`);
  if (result.error) console.log(`[E2E] 错误：${result.error}`);
}

function printSummary(results: SuiteResult[], ok: boolean) {
  console.log('\n=== E2E 套件汇总（主/目录独立执行，不短路）===');
  for (const result of results) {
    console.log(
      `${result.label}: exit=${result.exitCode ?? 'none'} ${statsText(result.stats)} 用时=${seconds(result.durationMs)} 日志=${result.logPath}`,
    );
  }
  const failedSuites = results.filter((result) => !result.ok);
  if (ok) {
    console.log(`总结果：通过（${results.length}/${results.length} 套件 exit=0）；总退出码=0`);
    return;
  }
  const names = failedSuites.map((result) => result.label).join('、') || '无';
  console.log(`总结果：失败（失败套件：${names}；失败不短路，后续套件已执行）；总退出码=1`);
}

export async function runSuites(options: RunOptions) {
  mkdirSync(SUITE_DIR, { recursive: true });
  const extraArgs = options.extraArgs ?? [];
  const results: SuiteResult[] = [];

  for (const suite of options.suites) {
    console.log(
      `\n[E2E] 开始 ${suite.label}（${suite.id}）：${[suite.command, ...suite.args, ...extraArgs].join(' ')}`,
    );
    results.push(await runOne(suite, extraArgs));
    printSuiteResult(results[results.length - 1]!);
  }

  const ok = results.length > 0 && results.every((result) => result.ok);
  const summary = {
    generatedAt: new Date().toISOString(),
    extraArgs,
    ok,
    exitCode: ok ? 0 : 1,
    suites: results,
  };
  writeFileSync(path.join(SUITE_DIR, 'summary.json'), `${JSON.stringify(summary, null, 2)}\n`);
  printSummary(results, ok);
  return { results, ok, exitCode: summary.exitCode };
}

function isEntryPoint() {
  const entry = process.argv[1];
  return Boolean(entry) && import.meta.url === pathToFileURL(path.resolve(entry)).href;
}

if (isEntryPoint()) {
  const listOnly = process.argv.includes('--list');
  runSuites({ suites: defaultSuites(), extraArgs: process.argv.slice(2) })
    .then((result) => {
      if (listOnly) console.log('\n[E2E] --list：只收集用例，未实际执行。');
      process.exitCode = result.exitCode;
    })
    .catch((error: unknown) => {
      console.error(`[E2E] 运行器失败：${(error as Error).message}`);
      process.exitCode = 1;
    });
}
