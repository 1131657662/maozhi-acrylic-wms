import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import type { StatementGenerateOutcome } from '@wms/contracts';
import { statementCopy } from '../src/features/statements/copy';
import {
  canViewStatementOutcome,
  shouldOpenSingleStatementOutcome,
  summarizeStatementOutcomes,
} from '../src/features/statements/outcomes';

const source = readFileSync(new URL('../src/features/statements/generate-modal.tsx', import.meta.url), 'utf8');

function outcome(
  ownerCode: string,
  result: StatementGenerateOutcome['result'],
  statementId: string | null = null,
): StatementGenerateOutcome {
  return {
    ownerCode,
    ownerName: `${ownerCode}货主`,
    result,
    statementId,
    statementNo: statementId ? `YUE-${ownerCode}` : null,
    version: statementId ? 1 : null,
    reason:
      result === 'failed' ? '该货主月单生成失败' : result === 'skipped' ? '本业务月无已确认收发，批量生成已跳过' : null,
  };
}

test('F21 0 家、1 家、混合结果均按逐户结果计数，不把失败/跳过算成成功', () => {
  assert.deepEqual(summarizeStatementOutcomes([]), { total: 0, created: 0, unchanged: 0, skipped: 0, failed: 0 });
  const created = outcome('A', 'created', 'statement-a');
  assert.deepEqual(summarizeStatementOutcomes([created]), {
    total: 1,
    created: 1,
    unchanged: 0,
    skipped: 0,
    failed: 0,
  });
  const skipped = outcome('B', 'skipped');
  const failed = outcome('C', 'failed');
  assert.deepEqual(summarizeStatementOutcomes([created, outcome('A2', 'unchanged', 'statement-a2'), skipped, failed]), {
    total: 4,
    created: 1,
    unchanged: 1,
    skipped: 1,
    failed: 1,
  });
  assert.equal(shouldOpenSingleStatementOutcome([]), false);
  assert.equal(shouldOpenSingleStatementOutcome([skipped]), false);
  assert.equal(shouldOpenSingleStatementOutcome([failed]), false);
  assert.equal(shouldOpenSingleStatementOutcome([created]), true);
  assert.equal(shouldOpenSingleStatementOutcome([outcome('A3', 'unchanged', 'statement-a3')]), true);
  assert.equal(shouldOpenSingleStatementOutcome([created, skipped]), false);
});

test('F21 仅已生成/无变化的月单可查看；失败/跳过即使误带标识也不提供查看入口', () => {
  assert.equal(canViewStatementOutcome(outcome('A', 'created', 'statement-a')), true);
  assert.equal(canViewStatementOutcome(outcome('A', 'unchanged', 'statement-a')), true);
  assert.equal(canViewStatementOutcome(outcome('B', 'skipped')), false);
  assert.equal(canViewStatementOutcome(outcome('C', 'failed')), false);
  assert.equal(canViewStatementOutcome(outcome('D', 'failed', 'unexpected-statement-id')), false);
  assert.equal(canViewStatementOutcome(outcome('E', 'skipped', 'unexpected-statement-id')), false);
  assert.equal(canViewStatementOutcome(outcome('F', 'created', null)), false);
});

test('F21 弹窗只要收到结果就展示逐户结果（含 0/单条），单条成功才自动打开月单', () => {
  assert.equal(source.includes('outcomes ? <GenerateOutcomes outcomes={outcomes} onView={onView} /> : null'), true);
  assert.equal(source.includes('outcomes.length > 1'), false);
  assert.equal(source.includes('shouldOpenSingleStatementOutcome(result.items)'), true);
  assert.equal(source.includes('canViewStatementOutcome(row)'), true);
  assert.equal(source.includes('statement-generate-empty'), true);
  assert.equal(source.includes('statement-generate-result-summary'), true);
  assert.equal(statementCopy.generateForm.resultEmpty.includes('未生成月单'), true);
  assert.equal(
    statementCopy.generateForm.resultSummary({ created: 1, unchanged: 1, skipped: 1, failed: 1 }),
    '已生成 1 家 · 无变化 1 家 · 已跳过 1 家 · 失败 1 家',
  );
});
