import { readdir, readFile } from 'node:fs/promises';
import { extname, join, relative } from 'node:path';
import ts from 'typescript';
import { FORBIDDEN_WORDS, FULL_FORBIDDEN_WORDS, type AllowlistPhrase, type CopyHit, type TextKind } from './types.ts';

const SOURCE_EXTENSIONS = new Set(['.ts', '.tsx']);
const GENERATED_DIRECTORIES = new Set(['.umi', '.umi-production', '.umi-test', 'node_modules']);

export interface FullScanRoot {
  readonly key: 'web' | 'contracts' | 'api';
  readonly label: string;
  readonly directory: string;
}

/** check:copy:full 的全栈 roots；不包含 tests/migrations/docs/scripts/.local。 */
export const FULL_SCAN_ROOTS: readonly FullScanRoot[] = [
  { key: 'web', label: 'Web', directory: 'apps/web/src' },
  { key: 'contracts', label: '契约', directory: 'packages/contracts/src' },
  { key: 'api', label: 'API', directory: 'apps/api/src' },
] as const;

/**
 * 仅排除明确的开发者文档源文件：OpenAPI 生成/描述文件 `apps/api/src/**\/*openapi*.ts`。
 * 这些文件只被 apps/api/src/openapi.ts 与 scripts/openapi.ts（生成 docs/api/openapi.json）
 * 及同族 openapi 文件引用，不被运行时业务路径引用；不是用户可见消息/模板/导出/打印/计费。
 * 其他 backend 路径（包括 db/**、features/** 的错误/消息/模板）一律不得排除。
 */
export function isDeveloperOnlySource(file: string): boolean {
  const normalized = file.replaceAll('\\', '/');
  return normalized.startsWith('apps/api/src/') && /(^|\/)[^/]*openapi[^/]*\.ts$/i.test(normalized);
}

/**
 * 仅内部迁移/启动/回退守卫/启动检查/样本内部标签（队长 2026-12-22 裁定可逐项排除）。
 * 这些文件不通过 HTTP/API/UI 返回消息（只由迁移脚本、启动检查、回退守卫或样本工具使用）；
 * 每项在 check:copy:full 输出中逐项列出，不加入 allowlist；其他 backend 路径一律不排除。
 * 注意：db/product-eligibility.ts 不在本清单（已按可见候选修复，仍受扫描）。
 * db/billing-migration.ts 单独列在 INTERNAL_MIGRATION_GUARD_SOURCES：该文件被计费 HTTP guards 引用
 * （requireBilling），但 HTTP 可见提示不是本地字面量，而是 contracts 的 BILLING_TEXT.notMigrated；
 * 本地旧字面量仅位于 guardBillingDown 的迁移回退拒绝错误（只由 migrations down 调用，不经 HTTP/API/UI）。
 * 因此只按“内部迁移回退守卫”分类排除并输出精确理由，不用“整文件不经 HTTP 到达”的泛化理由；
 * contracts 全量扫描与 scan.test.ts 防回归共同覆盖 HTTP 可达文案。
 */
export const INTERNAL_NON_USER_SOURCES: readonly string[] = [
  'apps/api/src/db/master-readiness.ts',
  'apps/api/src/db/migrate.ts',
  'apps/api/src/db/p24-migration.ts',
  'apps/api/src/db/owner-migration.ts',
  'apps/api/src/db/p3-0e-migration.ts',
  'apps/api/src/db/bucket-migration.ts',
  'apps/api/src/db/stocktake-owner-migration.ts',
  'apps/api/src/db/sample-reader.ts',
] as const;

export function isInternalNonUserSource(file: string): boolean {
  return INTERNAL_NON_USER_SOURCES.includes(file.replaceAll('\\', '/'));
}

/** 仅内部迁移回退守卫文案文件（HTTP 可达函数只委托 contracts 文案；本地字面量只存于 down 守卫）。 */
export const INTERNAL_MIGRATION_GUARD_SOURCES: readonly string[] = [
  'apps/api/src/db/billing-migration.ts',
] as const;

export function isInternalMigrationGuardSource(file: string): boolean {
  return INTERNAL_MIGRATION_GUARD_SOURCES.includes(file.replaceAll('\\', '/'));
}

interface TextNode {
  readonly text: string;
  readonly pos: number;
  readonly kind: TextKind;
}

async function sourceFiles(directory: string): Promise<string[]> {
  const entries = await readdir(directory, { withFileTypes: true });
  const files: string[] = [];
  for (const entry of entries.sort((left, right) => left.name.localeCompare(right.name))) {
    if (entry.isSymbolicLink()) throw new Error(`扫描范围内不支持符号链接：${join(directory, entry.name)}`);
    if (entry.isDirectory() && !GENERATED_DIRECTORIES.has(entry.name)) {
      files.push(...(await sourceFiles(join(directory, entry.name))));
    }
    if (entry.isFile() && SOURCE_EXTENSIONS.has(extname(entry.name)) && !entry.name.endsWith('.d.ts')) {
      files.push(join(directory, entry.name));
    }
  }
  return files;
}

/** 只取界面可能展示的文本：字符串字面量、模板字面量片段、JSX 文本；注释与标识符不参与。 */
function collectTextNodes(sourceFile: ts.SourceFile): TextNode[] {
  const nodes: TextNode[] = [];
  const collect = (node: ts.Node): void => {
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
      nodes.push({ text: node.text, pos: node.getStart(sourceFile), kind: 'string' });
    } else if (ts.isTemplateExpression(node)) {
      nodes.push({ text: node.head.text, pos: node.head.getStart(sourceFile), kind: 'template' });
      for (const span of node.templateSpans) {
        nodes.push({ text: span.literal.text, pos: span.literal.getStart(sourceFile), kind: 'template' });
      }
    } else if (ts.isJsxText(node)) {
      nodes.push({ text: node.text, pos: node.getStart(sourceFile), kind: 'jsx-text' });
    }
    ts.forEachChild(node, collect);
  };
  collect(sourceFile);
  return nodes;
}

function maskPhrases(text: string, phrases: readonly AllowlistPhrase[]): string {
  let masked = text;
  for (const phrase of phrases) masked = masked.split(phrase.text).join('');
  return masked;
}

function compact(text: string): string {
  const value = text.replace(/\s+/g, ' ').trim();
  return value.length > 120 ? `${value.slice(0, 120)}…` : value;
}

export function scanSource(
  file: string,
  source: string,
  phrases: readonly AllowlistPhrase[] = [],
  words: readonly string[] = FORBIDDEN_WORDS,
): CopyHit[] {
  const scriptKind = file.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
  const sourceFile = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, scriptKind);
  const hits: CopyHit[] = [];
  const seen = new Set<string>();
  for (const node of collectTextNodes(sourceFile)) {
    const candidate = maskPhrases(node.text, phrases);
    for (const word of words) {
      if (!candidate.includes(word)) continue;
      const line = sourceFile.getLineAndCharacterOfPosition(node.pos).line + 1;
      const text = compact(node.text);
      const key = `${line}\u0000${word}\u0000${text}`;
      if (seen.has(key)) continue;
      seen.add(key);
      hits.push({ file: file.replaceAll('\\', '/'), line, word, text, kind: node.kind });
    }
  }
  return hits;
}

export async function scanWeb(
  repository: string,
  phrases: readonly AllowlistPhrase[],
): Promise<{ hits: CopyHit[]; files: number }> {
  const files = await sourceFiles(join(repository, 'apps/web/src'));
  const hits: CopyHit[] = [];
  for (const file of files) {
    const source = await readFile(file, 'utf8');
    hits.push(...scanSource(relative(repository, file).replaceAll('\\', '/'), source, phrases));
  }
  return { hits, files: files.length };
}

export interface FullScanRootResult {
  readonly key: FullScanRoot['key'];
  readonly label: string;
  readonly files: number;
  readonly hits: CopyHit[];
  readonly excluded: string[];
}

export interface FullScanResult {
  readonly roots: FullScanRootResult[];
  readonly hits: CopyHit[];
  readonly excluded: string[];
  readonly files: number;
}

export async function scanFull(
  repository: string,
  phrases: readonly AllowlistPhrase[],
): Promise<FullScanResult> {
  const roots: FullScanRootResult[] = [];
  for (const root of FULL_SCAN_ROOTS) {
    const files = await sourceFiles(join(repository, root.directory));
    const hits: CopyHit[] = [];
    const excluded: string[] = [];
    let scanned = 0;
    for (const file of files) {
      const relativeFile = relative(repository, file).replaceAll('\\', '/');
      if (
        isDeveloperOnlySource(relativeFile) ||
        isInternalNonUserSource(relativeFile) ||
        isInternalMigrationGuardSource(relativeFile)
      ) {
        excluded.push(relativeFile);
        continue;
      }
      const source = await readFile(file, 'utf8');
      hits.push(...scanSource(relativeFile, source, phrases, FULL_FORBIDDEN_WORDS));
      scanned++;
    }
    roots.push({ key: root.key, label: root.label, files: scanned, hits, excluded });
  }
  return {
    roots,
    hits: roots.flatMap((root) => root.hits),
    excluded: roots.flatMap((root) => root.excluded),
    files: roots.reduce((total, root) => total + root.files, 0),
  };
}
