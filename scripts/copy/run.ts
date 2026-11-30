import { loadCopyAllowlist, matchCopyHits } from './allowlist.ts';
import { scanWeb } from './scan.ts';
import type { CopyHit } from './types.ts';

export interface RunCopyCheckOptions {
  readonly repository: string;
  readonly strict?: boolean;
  readonly write?: (line: string) => void;
}

function location(hit: CopyHit): string {
  return `${hit.file}:${hit.line} [${hit.word}]「${hit.text}」`;
}

function compareHits(left: CopyHit, right: CopyHit): number {
  return left.file.localeCompare(right.file) || left.line - right.line || left.word.localeCompare(right.word);
}

export async function runCopyCheck(options: RunCopyCheckOptions): Promise<number> {
  const write = options.write ?? console.log;
  try {
    const allowlist = await loadCopyAllowlist(options.repository);
    const { hits, files } = await scanWeb(options.repository, allowlist.phrases);
    const result = matchCopyHits(hits, allowlist);
    const failures = [...result.violations];
    if (options.strict) {
      failures.push(...result.allowed.filter(({ entry }) => entry.kind === 'legacy').map(({ hit }) => hit));
    }
    for (const hit of failures.sort(compareHits)) write(`禁用词命中：${location(hit)}`);
    for (const entry of result.stale) write(`待清理白名单：${entry.file} [${entry.word}] — ${entry.reason}`);
    const business = result.allowed.filter(({ entry }) => entry.kind === 'business').length;
    const legacy = result.allowed.length - business;
    write(
      `Web TS/TSX ${files}；禁用词命中 ${failures.length}；业务豁免 ${business}；存量豁免 ${legacy}；待清理白名单 ${result.stale.length}${options.strict ? '（--strict：存量豁免计入失败）' : ''}`,
    );
    if (failures.length === 0) return 0;
    write('处理：改为业务中文；确属已批准业务词时，在 scripts/copy/allowlist.json 追加 file+word 并写明原因。');
    return 1;
  } catch (error: unknown) {
    write(`文案检查失败：${error instanceof Error ? error.message : String(error)}`);
    return 1;
  }
}
