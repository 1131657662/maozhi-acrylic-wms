import assert from 'node:assert/strict';
import test from 'node:test';
import { mergeChangedPaths, parseUntrackedStatus } from './changes.ts';

test('parseUntrackedStatus 只取未跟踪（??）条目，忽略已跟踪修改/新增', () => {
  const output = [
    '?? apps/web/src/features/inbound/new-file.ts',
    ' M apps/web/src/text.ts',
    'A  apps/web/src/features/outbound/new-file.ts',
    '?? tests/e2e/new.spec.ts',
    '',
  ].join('\0');
  assert.deepEqual(parseUntrackedStatus(output), [
    'apps/web/src/features/inbound/new-file.ts',
    'tests/e2e/new.spec.ts',
  ]);
});

test('parseUntrackedStatus 忽略 rename/copy 的第二个路径 token', () => {
  const output = ['R  apps/web/src/new.ts', 'apps/web/src/old.ts', ''].join('\0');
  assert.deepEqual(parseUntrackedStatus(output), []);
});

test('mergeChangedPaths 合并 tracked/deleted/untracked 并去重排序', () => {
  const merged = mergeChangedPaths(
    ['apps/web/src/b.ts'],
    ['apps/api/src/x.ts'],
    ['apps/web/src/a.ts', 'apps/web/src/b.ts'],
  );
  assert.deepEqual(merged, [
    { file: 'apps/api/src/x.ts', deleted: true },
    { file: 'apps/web/src/a.ts', deleted: false },
    { file: 'apps/web/src/b.ts', deleted: false },
  ]);
});

test('同一路径的删除标记优先于其它来源', () => {
  assert.deepEqual(mergeChangedPaths([], ['a.ts'], ['a.ts']), [{ file: 'a.ts', deleted: true }]);
});
