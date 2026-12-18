import assert from 'node:assert/strict';
import test from 'node:test';
import { scanCheckReasonText } from '@wms/contracts';
import { text as scanText } from '../src/features/scan-workbench/copy';
import { workListCopy } from '../src/features/work-list/copy';

test('P24 scan/work-list copy no longer claims manual attribution for unmapped barcodes', () => {
  assert.doesNotMatch(scanText.notice, /人工确认归属/);
  assert.match(scanText.notice, /未映射条码仅资料/);
  assert.match(scanText.notice, /不能作为有效扫码项/);
  assert.match(workListCopy.lookupUnmappedTitle, /仅资料/);
  assert.match(workListCopy.lookupUnmappedTitle, /不能作为有效扫码项/);
  assert.match(workListCopy.lookupUnmappedBlocked, /不能作为有效扫码项/);
});

test('P24 scan reason labels cover unmapped/ambiguous/invalid/other owner', () => {
  assert.equal(scanCheckReasonText.unmapped, '目录有该条码但未映射商品，不能作为有效扫码项');
  assert.equal(scanCheckReasonText.ambiguous, '目录中该条码对应存在歧义，不能作为有效扫码项');
  assert.equal(scanCheckReasonText.invalid_target, '条码对应商品已失效或不属于当前货主');
  assert.equal(scanCheckReasonText.other_owner, '该条码属于其他货主目录');
  assert.equal(scanCheckReasonText.available, '有效');
});

test('P24 pending review is single-listed and excluded from effective totals', () => {
  const line = workListCopy.pendingReviewLine(2, 3, '0.900');
  assert.match(line, /待核对/);
  assert.match(line, /不计入有效作业与装车统计/);
  assert.match(workListCopy.pendingReviewHint, /不计入有效清单/);
  assert.match(scanText.pendingReviewLine(2, '0.900'), /不计入有效扫码与统计/);
  assert.match(scanText.reviewExcludedHint, /不计入有效扫码/);
  for (const reason of ['directory_corrected', 'line_changed', 'product_changed', 'line_cancelled', 'unmapped']) {
    assert.ok(scanText.reviewReasonLabels[reason], `${reason} label missing`);
    assert.ok(workListCopy.reviewReasonLabels[reason], `${reason} work-list label missing`);
  }
});
