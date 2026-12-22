import { loadCopyAllowlist, matchCopyHits } from './allowlist.ts';
import {
  isDeveloperOnlySource,
  isInternalMigrationGuardSource,
  isInternalNonUserSource,
  scanFull,
  scanWeb,
} from './scan.ts';
import type { CopyHit } from './types.ts';

export interface RunCopyCheckOptions {
  readonly repository: string;
  readonly strict?: boolean;
  readonly full?: boolean;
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
    // 入口脚本只传 repository/strict；--full 与未显式传入的 --strict 在此从 argv 解析，
    // 以保持 scripts/check-copy.ts 无需改动即可支持两种模式。
    const argv = process.argv.slice(2);
    const full = options.full ?? argv.includes('--full');
    const strict = (options.strict ?? argv.includes('--strict')) || full;
    const fullScan = full ? await scanFull(options.repository, allowlist.phrases) : null;
    const webScan = fullScan ? null : await scanWeb(options.repository, allowlist.phrases);
    const hits = fullScan ? fullScan.hits : webScan!.hits;
    const files = fullScan ? fullScan.files : webScan!.files;
    const result = matchCopyHits(hits, allowlist);
    const failures = [...result.violations];
    if (strict) {
      failures.push(...result.allowed.filter(({ entry }) => entry.kind === 'legacy').map(({ hit }) => hit));
    }
    for (const hit of failures.sort(compareHits)) write(`禁用词命中：${location(hit)}`);
    for (const entry of result.stale) write(`待清理白名单：${entry.file} [${entry.word}] — ${entry.reason}`);
    const developerDocs = fullScan ? fullScan.excluded.filter((file) => isDeveloperOnlySource(file)) : [];
    const internalOnly = fullScan ? fullScan.excluded.filter((file) => isInternalNonUserSource(file)) : [];
    const migrationGuards = fullScan ? fullScan.excluded.filter((file) => isInternalMigrationGuardSource(file)) : [];
    if (fullScan) {
      write(`排除清单/理由（仅开发者文档/仅内部非用户可见，合计 ${fullScan.excluded.length} 个；不加入 allowlist）：`);
      write(
        `  - OpenAPI 开发者文档源码（${developerDocs.length} 个）：apps/api/src/**/*openapi*.ts，仅 OpenAPI 文档生成/类型定义（scripts/openapi.ts → docs/api/openapi.json），不被运行时业务路径引用`,
      );
      for (const excluded of developerDocs) write(`    ${excluded}`);
      write(
        `  - 仅内部迁移/启动/回退守卫/启动检查/样本内部标签（${internalOnly.length} 个）：仅由迁移脚本、启动检查、回退守卫或样本工具使用，不经 HTTP/API/UI 返回；已按队长裁定逐项核实，不包含 db/product-eligibility.ts`,
      );
      for (const excluded of internalOnly) write(`    ${excluded}`);
      write(
        `  - 仅内部迁移回退守卫（${migrationGuards.length} 个）：本地字面量只位于 guardBillingDown 的 down 回退拒绝错误（只由迁移脚本调用，不经 HTTP/API/UI）；HTTP 可达的 requireBilling 仅委托 contracts 的 BILLING_TEXT.notMigrated（contracts 全量扫描覆盖，scan.test.ts 防回归）`,
      );
      for (const excluded of migrationGuards) write(`    ${excluded}`);
    }
    const business = result.allowed.filter(({ entry }) => entry.kind === 'business').length;
    const legacy = result.allowed.length - business;
    if (fullScan) {
      const byRoot = fullScan.roots.map((root) => `${root.label} TS/TSX ${root.files}`).join('；');
      const exclusions = fullScan.excluded.length;
      write(
        `全栈扫描：${byRoot}（合计 ${files} 文件）；禁用词命中 ${failures.length}；业务豁免 ${business}；存量豁免 ${legacy}；待清理白名单 ${result.stale.length}（--full：存量豁免与待清理白名单计入失败；排除 ${exclusions} 个：OpenAPI 开发者文档 ${developerDocs.length} + 内部迁移/启动/样本 ${internalOnly.length} + 内部迁移回退守卫 ${migrationGuards.length}）`,
      );
    } else {
      write(
        `Web TS/TSX ${files}；禁用词命中 ${failures.length}；业务豁免 ${business}；存量豁免 ${legacy}；待清理白名单 ${result.stale.length}${
          options.strict ? '（--strict：存量豁免计入失败）' : ''
        }`,
      );
    }
    if (failures.length === 0 && !(strict && result.stale.length > 0)) return 0;
    write('处理：改为业务中文；确属已批准业务词时，在 scripts/copy/allowlist.json 追加 file+word 并写明原因。');
    return 1;
  } catch (error: unknown) {
    write(`文案检查失败：${error instanceof Error ? error.message : String(error)}`);
    return 1;
  }
}
