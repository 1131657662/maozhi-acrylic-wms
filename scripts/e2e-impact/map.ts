import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, posix } from 'node:path';

/** impact-map 中表示「全部 E2E spec」的取值；用于契约、迁移、共享壳等全局影响。 */
export const ALL = 'all';
export const IMPACT_MAP_FILE = 'tests/e2e/impact-map.json';

const SPEC_PATTERN = /^tests\/e2e\/[^/]+\.spec\.ts$/;
const CATALOG_SPEC_PATTERN = /^tests\/e2e\/catalog-.*\.spec\.ts$/;
const INVALID_PREFIX_PATTERN = /[\\*?[\]{}]/;

export interface ImpactSkipEntry {
  readonly prefix: string;
  readonly reason: string;
}

export interface ImpactMap {
  readonly skip: readonly ImpactSkipEntry[];
  readonly map: Readonly<Record<string, readonly string[] | typeof ALL>>;
}

export interface ImpactSkippedPath {
  readonly file: string;
  readonly reason: string;
}

export interface ImpactChange {
  readonly file: string;
  /** 相对 base 已删除的文件：按路径映射；删除 spec 时跑其余全部 spec。 */
  readonly deleted?: boolean;
}

export interface ImpactResult {
  readonly specs: string[];
  readonly unmapped: string[];
  readonly skipped: ImpactSkippedPath[];
}

export function listSpecFiles(repository: string): string[] {
  return readdirSync(join(repository, 'tests/e2e'))
    .map((name) => `tests/e2e/${name}`)
    .filter((file) => SPEC_PATTERN.test(file))
    .sort();
}

/** 目录套件由 playwright.catalog.config.ts 的 testMatch 单独运行。 */
export function isCatalogSpec(file: string): boolean {
  return CATALOG_SPEC_PATTERN.test(file);
}

export function loadImpact(repository: string): { impact: ImpactMap; allSpecs: string[] } {
  const raw: unknown = JSON.parse(readFileSync(join(repository, IMPACT_MAP_FILE), 'utf8'));
  const allSpecs = listSpecFiles(repository);
  return { impact: validateImpactMap(raw, repository, allSpecs), allSpecs };
}

export function validateImpactMap(value: unknown, repository: string, allSpecs: readonly string[]): ImpactMap {
  if (!isRecord(value) || !Array.isArray(value.skip) || !isRecord(value.map)) {
    throw new Error('impact-map 必须是 { skip: [], map: {} }');
  }
  const skip = value.skip.map((entry: unknown, index: number) => readSkip(entry, `skip[${index}]`));
  const map: Record<string, readonly string[] | typeof ALL> = {};
  for (const [rawPrefix, rawSpecs] of Object.entries(value.map)) {
    const prefix = readPrefix(rawPrefix, repository, `map[${rawPrefix}]`);
    map[prefix] = rawSpecs === ALL ? ALL : readSpecs(rawSpecs, prefix, allSpecs);
  }
  for (const entry of skip) {
    if (entry.prefix in map) throw new Error(`impact-map 前缀同时出现在 map 与 skip：${entry.prefix}`);
  }
  return { skip, map };
}

/** 最长前缀命中；tests/e2e 的 spec 只跑自身，helper/fixture 变更按全部 spec 处理。 */
export function resolveImpact(
  changes: readonly (string | ImpactChange)[],
  impact: ImpactMap,
  allSpecs: readonly string[],
): ImpactResult {
  const specs = new Set<string>();
  const unmapped: string[] = [];
  const skipped: ImpactSkippedPath[] = [];
  for (const raw of changes) {
    const change: ImpactChange = typeof raw === 'string' ? { file: raw } : raw;
    const file = normalizePath(change.file);
    if (!file) continue;
    if (change.deleted && SPEC_PATTERN.test(file)) {
      // 删除 spec 会改变覆盖：必须同步 impact-map，不得静默少跑。
      unmapped.push(file);
      continue;
    }
    if (SPEC_PATTERN.test(file)) {
      specs.add(file);
      continue;
    }
    if (file === IMPACT_MAP_FILE) {
      skipped.push({ file, reason: 'impact-map 由单测校验，不跑 E2E' });
      continue;
    }
    const prefix = bestPrefix(file, Object.keys(impact.map));
    if (prefix !== undefined) {
      const value = impact.map[prefix]!;
      for (const spec of value === ALL ? allSpecs : value) specs.add(spec);
      continue;
    }
    const skipEntry = bestSkip(file, impact.skip);
    if (skipEntry) {
      skipped.push({ file, reason: skipEntry.reason });
      continue;
    }
    unmapped.push(file);
  }
  return { specs: [...specs].sort(), unmapped, skipped };
}

function readPrefix(raw: string, repository: string, where: string): string {
  if (
    !raw ||
    raw !== raw.trim() ||
    raw.startsWith('/') ||
    INVALID_PREFIX_PATTERN.test(raw) ||
    posix.normalize(raw) !== raw
  ) {
    throw new Error(`${where} 前缀必须是仓库相对的 POSIX 路径`);
  }
  if (raw.split('/').includes('..')) throw new Error(`${where} 前缀不能跳出仓库`);
  const target = join(repository, raw);
  if (!existsSync(target)) throw new Error(`${where} 路径不存在：${raw}`);
  const stats = statSync(target);
  if (raw.endsWith('/') ? !stats.isDirectory() : !stats.isFile()) {
    throw new Error(`${where} 目录前缀必须以 / 结尾，文件前缀必须是精确文件：${raw}`);
  }
  return raw;
}

function readSkip(value: unknown, where: string): ImpactSkipEntry {
  if (!isRecord(value)) throw new Error(`${where} 必须是对象`);
  const { prefix, reason } = value;
  if (typeof prefix !== 'string' || !prefix.trim() || typeof reason !== 'string' || !reason.trim()) {
    throw new Error(`${where} 需要非空的 prefix 与 reason`);
  }
  if (prefix.startsWith('/') || INVALID_PREFIX_PATTERN.test(prefix)) throw new Error(`${where} 前缀不合法`);
  return { prefix, reason };
}

function readSpecs(value: unknown, prefix: string, allSpecs: readonly string[]): readonly string[] {
  if (!Array.isArray(value)) throw new Error(`map[${prefix}] 必须是 spec 数组或 "all"`);
  const specs = value.map((spec: unknown) => {
    if (typeof spec !== 'string' || !SPEC_PATTERN.test(spec)) {
      throw new Error(`map[${prefix}] spec 必须是 tests/e2e/*.spec.ts：${JSON.stringify(spec)}`);
    }
    if (!allSpecs.includes(spec)) throw new Error(`map[${prefix}] 引用的 spec 不存在：${spec}`);
    return spec;
  });
  if (new Set(specs).size !== specs.length) throw new Error(`map[${prefix}] spec 重复`);
  return specs;
}

function bestPrefix(file: string, prefixes: readonly string[]): string | undefined {
  let best: string | undefined;
  for (const prefix of prefixes) {
    if (!matchesPrefix(file, prefix)) continue;
    if (best === undefined || prefix.length > best.length) best = prefix;
  }
  return best;
}

function bestSkip(file: string, skip: readonly ImpactSkipEntry[]): ImpactSkipEntry | undefined {
  let best: ImpactSkipEntry | undefined;
  for (const entry of skip) {
    if (!matchesPrefix(file, entry.prefix)) continue;
    if (best === undefined || entry.prefix.length > best.prefix.length) best = entry;
  }
  return best;
}

function matchesPrefix(file: string, prefix: string): boolean {
  return prefix.endsWith('/') ? file.startsWith(prefix) : file === prefix;
}

function normalizePath(path: string): string {
  return path.replaceAll('\\', '/').replace(/^\.\//, '');
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
