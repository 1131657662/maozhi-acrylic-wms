import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { mergeChangedPaths, parseUntrackedStatus, type ChangedPath } from './e2e-impact/changes.ts';
import { isCatalogSpec, loadImpact, resolveImpact, type ImpactResult } from './e2e-impact/map.ts';

const REPOSITORY = fileURLToPath(new URL('../', import.meta.url));
const CATALOG_CONFIG = 'playwright.catalog.config.ts';

interface Options {
  base: string;
  dryRun: boolean;
  paths: string[] | undefined;
}

function parseArgs(argv: readonly string[]): Options {
  const options: Options = { base: 'HEAD', dryRun: false, paths: undefined };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index]!;
    if (arg === '--dry-run' || arg === '--list') {
      options.dryRun = true;
    } else if (arg === '--help' || arg === '-h') {
      printUsage();
      process.exit(0);
    } else if (arg === '--base') {
      options.base = requiredValue(argv, ++index, '--base');
    } else if (arg.startsWith('--base=')) {
      options.base = arg.slice('--base='.length);
    } else if (arg === '--paths') {
      options.paths = splitPaths(requiredValue(argv, ++index, '--paths'));
    } else if (arg.startsWith('--paths=')) {
      options.paths = splitPaths(arg.slice('--paths='.length));
    } else {
      throw new Error(`未知参数：${arg}`);
    }
  }
  if (!options.base) throw new Error('--base 不能为空');
  return options;
}

function requiredValue(argv: readonly string[], index: number, flag: string): string {
  const value = argv[index];
  if (!value || value.startsWith('--')) throw new Error(`${flag} 需要取值`);
  return value;
}

function splitPaths(value: string): string[] {
  return value
    .split(/[,;]/)
    .map((path) => path.trim())
    .filter(Boolean);
}

function gitStdout(args: readonly string[]): string {
  const result = spawnSync('git', args, { cwd: REPOSITORY, encoding: 'utf8' });
  if (result.status !== 0) throw new Error(`git ${args[0]} 失败：${result.stderr.trim()}`);
  return result.stdout;
}

function nulPaths(output: string): string[] {
  return output.split('\0').filter(Boolean);
}

function gitChangedPaths(base: string): ChangedPath[] {
  const verify = spawnSync('git', ['rev-parse', '--verify', '--quiet', `${base}^{commit}`], {
    cwd: REPOSITORY,
    encoding: 'utf8',
  });
  if (verify.status !== 0) throw new Error(`无效的 --base：${base}（不是可解析的 git ref）`);
  const tracked = nulPaths(gitStdout(['diff', '--name-only', '-z', '--diff-filter=ACMR', base, '--']));
  const deleted = nulPaths(gitStdout(['diff', '--name-only', '-z', '--diff-filter=D', base, '--']));
  const untracked = parseUntrackedStatus(gitStdout(['status', '--porcelain', '-z', '--untracked-files=all']));
  return mergeChangedPaths(tracked, deleted, untracked);
}

function report(options: Options, changedCount: number, result: ImpactResult): void {
  const source = options.paths ? `--paths（${changedCount} 个）` : `git diff + 未跟踪/删除（${options.base}）`;
  console.log(`E2E 影响分析：${source}；变更 ${changedCount} 个路径。`);
  for (const skipped of result.skipped) console.log(`跳过：${skipped.file}（${skipped.reason}）`);
  const main = result.specs.filter((spec) => !isCatalogSpec(spec)).length;
  const catalog = result.specs.length - main;
  console.log(`受影响 spec：主套件 ${main} 个、目录套件 ${catalog} 个。`);
  for (const spec of result.specs) console.log(`  ${spec}`);
}

function runPlaywright(specs: readonly string[], config?: string): number {
  const cli = createRequire(import.meta.url).resolve('@playwright/test/cli');
  const args = config ? ['test', '-c', config, ...specs] : ['test', ...specs];
  console.log(`运行：npx playwright ${args.join(' ')}`);
  const result = spawnSync(process.execPath, [cli, ...args], { cwd: REPOSITORY, stdio: 'inherit' });
  return result.status ?? 1;
}

function printUsage(): void {
  console.log(
    [
      '用法：npm run test:e2e:impact -- [--base=<ref>] [--paths=<a,b>] [--dry-run]',
      '  --base=<ref>  git 比较基准，默认 HEAD（工作区相对 HEAD）；批次收口用 --base=origin/master',
      '               变更包含未跟踪新文件与删除文件，二者都必须映射或 fail closed',
      '  --paths=...   以给定逗号分隔路径代替 git 变更（排障/验证用）',
      '  --dry-run     只打印受影响的 spec，不启动 Playwright',
      '无映射路径 fail closed 并退出 1；跳过与 all 映射见 tests/e2e/impact-map.json。',
    ].join('\n'),
  );
}

function main(): number {
  const options = parseArgs(process.argv.slice(2));
  const { impact, allSpecs } = loadImpact(REPOSITORY);
  const changed = options.paths ?? gitChangedPaths(options.base);
  const result = resolveImpact(changed, impact, allSpecs);
  report(options, changed.length, result);
  if (result.unmapped.length > 0) {
    console.error('未映射变更路径（fail closed，需补 tests/e2e/impact-map.json）：');
    for (const file of result.unmapped) console.error(`  ${file}`);
    return 1;
  }
  if (result.specs.length === 0) {
    console.log(
      changed.length === 0 ? '无变更路径（工作区干净）：无受影响 E2E。' : '无受影响 E2E：本次变更均在跳过清单内。',
    );
    return 0;
  }
  const mainSpecs = result.specs.filter((spec) => !isCatalogSpec(spec));
  const catalogSpecs = result.specs.filter(isCatalogSpec);
  if (options.dryRun) {
    if (mainSpecs.length > 0) console.log(`将运行：npx playwright test ${mainSpecs.join(' ')}`);
    if (catalogSpecs.length > 0) {
      console.log(`将运行：npx playwright test -c ${CATALOG_CONFIG} ${catalogSpecs.join(' ')}`);
    }
    return 0;
  }
  let status = 0;
  if (mainSpecs.length > 0) status = runPlaywright(mainSpecs);
  if (status === 0 && catalogSpecs.length > 0) status = runPlaywright(catalogSpecs, CATALOG_CONFIG);
  return status;
}

try {
  process.exitCode = main();
} catch (error: unknown) {
  console.error(`E2E 影响分析失败：${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
}
