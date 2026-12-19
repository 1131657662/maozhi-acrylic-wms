import assert from 'node:assert/strict';
import test from 'node:test';
import {
  gradeFieldEnabled,
  shouldClearGradeOnBatchChange,
} from '../src/features/document-lines/measure-policy';

test('P13-WX D3 出库计划行允许仅指定等级（批次不限），入库仍保持等级依附批次', () => {
  // 出库计划行（allowGradeWithoutBatch=true）：批次未选时等级仍可编辑；切换/清空批次不清空等级。
  assert.equal(gradeFieldEnabled(true, null), true);
  assert.equal(gradeFieldEnabled(true, undefined), true);
  assert.equal(gradeFieldEnabled(true, 'batch-a'), true);
  assert.equal(shouldClearGradeOnBatchChange(true, 'batch-a', null), false);
  assert.equal(shouldClearGradeOnBatchChange(true, null, 'batch-a'), false);
  assert.equal(shouldClearGradeOnBatchChange(true, 'batch-a', 'batch-b'), false);

  // 入库行（默认/allowGradeWithoutBatch=false）：未选批次时等级禁用；清空/切换批次才清空等级。
  assert.equal(gradeFieldEnabled(undefined, null), false);
  assert.equal(gradeFieldEnabled(false, undefined), false);
  assert.equal(gradeFieldEnabled(false, 'batch-a'), true);
  assert.equal(shouldClearGradeOnBatchChange(undefined, 'batch-a', null), true);
  assert.equal(shouldClearGradeOnBatchChange(false, 'batch-a', 'batch-b'), true);
  // 首次从无批次 hydrate 到有批次（模板/编辑回填）保留原等级，不误清。
  assert.equal(shouldClearGradeOnBatchChange(false, undefined, 'batch-a'), false);
  assert.equal(shouldClearGradeOnBatchChange(false, null, null), false);
});
