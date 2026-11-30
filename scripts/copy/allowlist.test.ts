import assert from 'node:assert/strict';
import test from 'node:test';
import { matchCopyHits, validateAllowlist } from './allowlist.ts';
import type { AllowlistFileEntry, CopyAllowlist, CopyHit } from './types.ts';

const FILE = 'apps/web/src/features/x/copy.ts';

function entry(overrides: Partial<AllowlistFileEntry> = {}): AllowlistFileEntry {
  return { file: FILE, word: '字段', kind: 'business', reason: 'P2-3 已批准文案', ...overrides };
}

function hit(overrides: Partial<CopyHit> = {}): CopyHit {
  return { file: FILE, line: 3, word: '字段', text: '新增字段', kind: 'string', ...overrides };
}

function allowlist(overrides: Partial<CopyAllowlist> = {}): CopyAllowlist {
  return { phrases: [{ text: '字段配置', reason: 'P2-3 已批准页签名' }], files: [entry()], ...overrides };
}

test('一条 file+word 条目放行该文件内的全部出现', () => {
  const result = matchCopyHits([hit(), hit({ line: 9, text: '字段已保存' })], allowlist());
  assert.equal(result.allowed.length, 2);
  assert.equal(result.violations.length, 0);
  assert.equal(result.stale.length, 0);
});

test('其他文件或词不在条目覆盖范围内', () => {
  const result = matchCopyHits(
    [hit({ file: 'apps/web/src/features/y/copy.ts' }), hit({ word: '校验', text: '校验失败' })],
    allowlist(),
  );
  assert.equal(result.violations.length, 2);
  assert.equal(result.stale.length, 1);
});

test('已不再出现的条目列为待清理，不算违规', () => {
  const result = matchCopyHits([], allowlist());
  assert.equal(result.violations.length, 0);
  assert.equal(result.stale.length, 1);
});

for (const file of [
  'apps/web/src/',
  'apps/web/src/**',
  'apps/web/src/*.ts',
  'apps/web/src/../x.ts',
  'apps/miniapp/x.ts',
]) {
  test(`拒绝宽泛或越界的 allowlist 路径 ${file}`, () => {
    assert.throws(() => validateAllowlist({ phrases: [], files: [entry({ file })] }), /精确/);
  });
}

test('allowlist 要求原因、合法词与 kind，并拒绝重复条目', () => {
  assert.throws(() => validateAllowlist({ phrases: [], files: [{ ...entry(), reason: '' }] }), /reason/);
  assert.throws(() => validateAllowlist({ phrases: [], files: [{ ...entry(), kind: 'other' }] }), /kind/);
  assert.throws(() => validateAllowlist({ phrases: [], files: [{ ...entry(), word: '供应商' }] }), /禁用词/);
  assert.throws(() => validateAllowlist({ phrases: [{ text: '业务词', reason: 'x' }], files: [] }), /禁用词/);
  assert.throws(() => validateAllowlist({ phrases: [], files: [entry(), entry()] }), /重复/);
});

test('合法 allowlist 原样通过校验', () => {
  assert.deepEqual(validateAllowlist(allowlist()), allowlist());
});
