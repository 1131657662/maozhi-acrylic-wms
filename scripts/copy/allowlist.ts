import { readFile } from 'node:fs/promises';
import { extname, join, posix } from 'node:path';
import {
  FORBIDDEN_WORDS,
  type AllowlistFileEntry,
  type AllowlistPhrase,
  type CopyAllowlist,
  type CopyHit,
  type CopyMatchResult,
  type ForbiddenWord,
  type MatchedHit,
} from './types.ts';

const ALLOWLIST_PATH = 'scripts/copy/allowlist.json';
const WEB_SOURCE_PREFIX = 'apps/web/src/';
const BROAD_PATH_PATTERN = /[\\*?\[\]{}]/;

export async function loadCopyAllowlist(repository: string): Promise<CopyAllowlist> {
  const raw: unknown = JSON.parse(await readFile(join(repository, ALLOWLIST_PATH), 'utf8'));
  return validateAllowlist(raw);
}

export function validateAllowlist(value: unknown): CopyAllowlist {
  if (!isRecord(value) || !Array.isArray(value.phrases) || !Array.isArray(value.files)) {
    throw new Error('allowlist 必须是 { phrases: [], files: [] }');
  }
  const phrases = value.phrases.map((entry: unknown, index: number) => readPhrase(entry, `phrases[${index}]`));
  const files = value.files.map((entry: unknown, index: number) => readFileEntry(entry, `files[${index}]`));
  assertUnique(phrases, files);
  return { phrases, files };
}

/** 文件+词条目放行该文件内的全部出现；未命中的条目作为「待清理白名单」返回，不静默保留。 */
export function matchCopyHits(hits: CopyHit[], allowlist: CopyAllowlist): CopyMatchResult {
  const used = new Set<AllowlistFileEntry>();
  const allowed: MatchedHit[] = [];
  const violations: CopyHit[] = [];
  for (const hit of hits) {
    const entry = allowlist.files.find((candidate) => candidate.file === hit.file && candidate.word === hit.word);
    if (!entry) {
      violations.push(hit);
      continue;
    }
    used.add(entry);
    allowed.push({ hit, entry });
  }
  return { allowed, violations, stale: allowlist.files.filter((entry) => !used.has(entry)) };
}

function readPhrase(value: unknown, where: string): AllowlistPhrase {
  if (!isRecord(value)) throw new Error(`${where} 必须是对象`);
  const text = requiredText(value, 'text', where);
  const reason = requiredText(value, 'reason', where);
  if (!FORBIDDEN_WORDS.some((word) => text.includes(word)))
    throw new Error(`${where} text 必须包含禁用词，否则删除该条`);
  return { text, reason };
}

function readFileEntry(value: unknown, where: string): AllowlistFileEntry {
  if (!isRecord(value)) throw new Error(`${where} 必须是对象`);
  const file = requiredText(value, 'file', where);
  if (
    !file.startsWith(WEB_SOURCE_PREFIX) ||
    posix.normalize(file) !== file ||
    BROAD_PATH_PATTERN.test(file) ||
    !['.ts', '.tsx'].includes(extname(file))
  ) {
    throw new Error(`${where} file 必须是 apps/web/src 下精确的 .ts/.tsx 路径`);
  }
  const word = requiredText(value, 'word', where);
  if (!isForbiddenWord(word)) throw new Error(`${where} word 不是受检禁用词`);
  const kind = value.kind;
  if (kind !== 'business' && kind !== 'legacy') throw new Error(`${where} kind 只能是 business 或 legacy`);
  return { file, word, kind, reason: requiredText(value, 'reason', where) };
}

function assertUnique(phrases: readonly AllowlistPhrase[], files: readonly AllowlistFileEntry[]): void {
  const texts = new Set<string>();
  for (const phrase of phrases) {
    if (texts.has(phrase.text)) throw new Error(`allowlist 短语重复：${phrase.text}`);
    texts.add(phrase.text);
  }
  const keys = new Set<string>();
  for (const entry of files) {
    const key = `${entry.file}\u0000${entry.word}`;
    if (keys.has(key)) throw new Error(`allowlist 条目重复：${entry.file} [${entry.word}]`);
    keys.add(key);
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isForbiddenWord(value: string): value is ForbiddenWord {
  return (FORBIDDEN_WORDS as readonly string[]).includes(value);
}

function requiredText(record: Record<string, unknown>, key: string, where: string): string {
  const value = record[key];
  if (typeof value !== 'string' || !value.trim()) throw new Error(`${where} 缺少 ${key}`);
  return value;
}
