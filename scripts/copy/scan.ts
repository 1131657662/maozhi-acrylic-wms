import { readdir, readFile } from 'node:fs/promises';
import { extname, join, relative } from 'node:path';
import ts from 'typescript';
import { FORBIDDEN_WORDS, type AllowlistPhrase, type CopyHit, type TextKind } from './types.ts';

const SOURCE_EXTENSIONS = new Set(['.ts', '.tsx']);
const GENERATED_DIRECTORIES = new Set(['.umi', '.umi-production', '.umi-test', 'node_modules']);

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

export function scanSource(file: string, source: string, phrases: readonly AllowlistPhrase[] = []): CopyHit[] {
  const scriptKind = file.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
  const sourceFile = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, scriptKind);
  const hits: CopyHit[] = [];
  const seen = new Set<string>();
  for (const node of collectTextNodes(sourceFile)) {
    const candidate = maskPhrases(node.text, phrases);
    for (const word of FORBIDDEN_WORDS) {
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
