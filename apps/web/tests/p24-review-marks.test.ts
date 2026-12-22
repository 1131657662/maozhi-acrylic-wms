import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { reviewMarkStatusLabels } from '@wms/contracts';
import {
  reviewMarkActionLabel,
  reviewMarkCanAct,
  reviewMarkCloseHint,
  reviewMarkCopy,
  reviewMarkKindLabel,
  reviewMarkStatusLabel,
  reviewMarkStatusTone,
} from '../src/features/outbound/review-marks-model';

const source = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');

test('F-07 待核对状态/类型/动作文案为业务中文，不依赖库值或颜色', () => {
  assert.deepEqual(reviewMarkCopy.statusLabels, reviewMarkStatusLabels);
  assert.equal(reviewMarkStatusLabel('pending'), '待核对');
  assert.equal(reviewMarkStatusLabel('resolved'), '已处理');
  assert.equal(reviewMarkStatusLabel('dismissed'), '已忽略');
  assert.equal(reviewMarkStatusTone('pending'), 'warning');
  assert.equal(reviewMarkStatusTone('resolved'), 'success');
  assert.equal(reviewMarkStatusTone('dismissed'), 'default');
  assert.equal(reviewMarkKindLabel('scan_fact'), '扫码记录');
  assert.equal(reviewMarkKindLabel('job_item'), '作业项');
  assert.equal(reviewMarkKindLabel('bucket_selection'), '按件重选货');
  assert.equal(reviewMarkActionLabel('resolved'), '标记已处理');
  assert.equal(reviewMarkActionLabel('dismissed'), '忽略');
});

test('F-07 canClose/actions/subjectActive 门禁：仅失效 subject 可关闭，有效 subject 禁用并提示', () => {
  const closable = { status: 'pending' as const, canClose: true, actions: ['resolved', 'dismissed'] as const, subjectActive: false };
  assert.equal(reviewMarkCanAct(closable), true);
  assert.equal(reviewMarkCloseHint(closable), null);
  assert.equal(reviewMarkCanAct({ ...closable, subjectActive: true, canClose: false, actions: [] }), false);
  assert.equal(
    reviewMarkCloseHint({ ...closable, subjectActive: true, canClose: false, actions: [] }),
    '请先在现有 Web 链路撤回/替换/归行后再关闭',
  );
  assert.equal(reviewMarkCanAct({ ...closable, canClose: false, actions: [] }), false);
  assert.equal(reviewMarkCanAct({ ...closable, actions: [] }), false);
  assert.equal(reviewMarkCanAct({ status: 'resolved', canClose: false, actions: [], subjectActive: false }), false);
  assert.equal(reviewMarkCanAct({ status: 'dismissed', canClose: false, actions: [], subjectActive: false }), false);
  assert.equal(reviewMarkCloseHint({ status: 'resolved', canClose: false, actions: [], subjectActive: false }), null);
});

test('F-07 接入接口、note 必填、二次确认与只读/无内部键', () => {
  const api = source('../src/features/outbound/review-marks-api.ts');
  assert.equal(api.includes('`/outbound/${orderId}/review-marks?${params}`'), true);
  assert.equal(api.includes('`/outbound/${orderId}/review-marks/${markId}/close`'), true);
  assert.equal(api.includes('ReviewMarkDecisionInput'), true);
  const component = source('../src/features/outbound/review-marks.tsx');
  assert.equal(component.includes('data-testid="review-marks-drawer"'), true);
  assert.equal(component.includes('data-testid="review-marks-table"'), true);
  assert.equal(component.includes('data-testid="review-marks-filter"'), true);
  assert.equal(component.includes('reviewMarkCanAct(row)'), true);
  assert.equal(component.includes('reviewMarkCloseHint(row)'), true);
  assert.equal(component.includes('data-testid="review-mark-cant-close"'), true);
  assert.equal(component.includes("'review-mark-active-hint'"), true);
  assert.equal(component.includes("'review-mark-close-hint'"), true);
  assert.equal(component.includes('reviewMarkKindLabel(row.subjectKind)'), true);
  assert.equal(component.includes('row.reasonText'), true);
  assert.equal(component.includes('maxLength={500}'), true);
  assert.equal(component.includes('disabled: !note.trim() || close.isPending'), true);
  assert.equal(component.includes('review-mark-decision'), true);
  assert.equal(component.includes('review-mark-note'), true);
  assert.equal(component.includes('review-mark-resolve'), true);
  assert.equal(component.includes('review-mark-dismiss'), true);
  // 不展示内部键：组件不读取/展示 subjectId/markId/ownerCode/catalogVersion 等（markId 仅用于请求定位与 rowKey）。
  assert.equal(component.includes('row.subjectId'), false);
  assert.equal(component.includes('mark.subjectId'), false);
  assert.equal(component.includes('markId：'), false);
  assert.equal(component.includes('catalogVersion'), false);
  assert.equal(component.includes('ownerCode'), false);
  assert.equal(component.includes('row.markId'), false);
  assert.equal(component.includes('row.reasonCode'), false);
  // 已处理只读：非 pending 不渲染处理按钮。
  assert.equal(component.includes("if (row.status !== 'pending')"), true);
});

test('F-07 出库作业与扫码工作台均有待核对入口（不新增路由）', () => {
  const confirm = source('../src/features/outbound/confirm.tsx');
  assert.equal(confirm.includes("import { ReviewMarksEntry } from './review-marks';"), true);
  assert.equal(confirm.includes('<ReviewMarksEntry orderId={order.id} />'), true);
  const workbench = source('../src/features/scan-workbench/workbench.tsx');
  assert.equal(workbench.includes("import { ReviewMarksEntry } from '../outbound/review-marks';"), true);
  assert.equal(
    workbench.includes('<ReviewMarksEntry orderId={order.id} testId="review-marks-entry-workbench" />'),
    true,
  );
  const entry = source('../src/features/outbound/review-marks.tsx');
  assert.equal(entry.includes("testId = 'review-marks-entry'"), true);
  // 不改既有撤回/替换/归行与有效统计口径：不在本组件内调用它们。
  assert.equal(entry.includes('scan-records'), false);
  assert.equal(entry.includes('work-list'), false);
  assert.equal(entry.includes('pending-items'), false);
});
