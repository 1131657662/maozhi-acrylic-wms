import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const source = readFileSync(new URL('../src/features/maintenance/restore-report.tsx', import.meta.url), 'utf8');

test('F20 恢复核验报告行 key 使用标签+序号，同名货主的多个核验项不会互相覆盖', () => {
  assert.equal(source.includes('rowKey="label"'), false);
  assert.match(source, /rowKey=\{\(row, index\) => `\$\{row\.label\}:\$\{index \?\? 0\}`\}/);
  assert.equal(source.includes("dataIndex: 'label'"), true);
  assert.equal(source.includes('VerificationItem'), true);
});
