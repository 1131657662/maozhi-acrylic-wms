import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { z } from 'zod';
import { parseResponse } from '../src/api/client';
import { ApiError, presentationFor } from '../src/api/errors';
import { errorUi } from '../src/text';

const source = readFileSync(new URL('../src/components/ErrorNotifications.tsx', import.meta.url), 'utf8');
const textSource = readFileSync(new URL('../src/text.ts', import.meta.url), 'utf8');
const schema = z.object({ ok: z.boolean() });
const envelope = (code: string, message: string, data: unknown = null, traceId = 'trace-xyz') =>
  JSON.stringify({ code, message, data, traceId });

async function failure(path: string, status: number, body: string, isWrite = true): Promise<ApiError> {
  try {
    await parseResponse(path, schema, new Response(body, { status }), isWrite);
  } catch (error) {
    if (error instanceof ApiError) return error;
    throw error;
  }
  throw new Error('预期失败但响应被当作成功');
}

test('R1/F25 全局通知不再统一追加“未保存/不会重复”：与页面共用 presentation，按稳定码+路径去重并分级', () => {
  assert.equal(/notSaved/.test(source), false);
  assert.equal(source.includes('未提交成功'), false);
  assert.equal(source.includes('重试不会重复'), false);
  assert.equal(source.includes('presentationFor'), true);
  assert.equal(source.includes('error.code || error.kind'), true);
  assert.equal(source.includes('error.requestPath || error.path'), true);
  assert.equal(source.includes('notification.warning'), true);
  assert.equal(source.includes('notification.error'), true);
  assert.equal(source.includes('target="_blank"'), true);
  assert.equal('notSaved' in errorUi, false);
  assert.equal(JSON.stringify(errorUi).includes('log_bin'), false);
  assert.equal(textSource.includes('log_bin_trust_function_creators'), false);
  assert.equal(textSource.includes('重试不会重复保存'), false);
  assert.equal(textSource.includes('未提交成功'), false);
});

test('R1/F25 未知结果：warning 级 + 查看本单/操作记录入口；明确拒绝：error 级各自真实原因，均不承诺未保存', async () => {
  const unknown = await failure(
    '/outbound/o-9/confirm',
    500,
    envelope('TRANSACTION_OUTCOME_UNKNOWN', '处理结果待核实', null, 'trace-xyz'),
  );
  const unknownView = presentationFor(unknown, { isAdmin: false });
  assert.equal(unknownView.outcome, 'unknown');
  assert.equal(unknownView.severity, 'warning');
  assert.equal(unknownView.title, '操作结果暂时无法确认');
  assert.ok(unknownView.actions.some((action) => action.label === '查看本单及发货记录' && action.href === '/outbound/o-9'));
  assert.ok(unknownView.actions.some((action) => action.href === '/audit'));
  for (const banned of ['未保存', '未提交成功', '不会重复', '重试不会', 'trace-xyz', 'TRANSACTION_OUTCOME_UNKNOWN'])
    assert.equal(unknownView.message.includes(banned), false, `未知结果通知不得出现：${banned}`);

  const rejected = await failure(
    '/outbound/o-9/confirm',
    409,
    envelope('PERIOD_CLOSED', '所属月份已关账', { period: '2026-12' }, 'trace-xyz'),
  );
  const rejectedView = presentationFor(rejected, { isAdmin: false });
  assert.equal(rejectedView.outcome, 'rejected');
  assert.equal(rejectedView.severity, 'error');
  assert.notEqual(rejectedView.title, unknownView.title);
  assert.ok(rejectedView.actions.some((action) => action.kind === 'contact'));
  assert.doesNotMatch(rejectedView.message, /该单据已被修改|未保存|trace-xyz/);
  const adminView = presentationFor(rejected, { isAdmin: true });
  assert.ok(adminView.actions.some((action) => action.href === '/maintenance?tab=period'));

  const print = await failure('/print/jobs', 502, envelope('PRINT_JOB_FAILED', '打印失败', { jobId: 'job-2', jobNo: 'DY-2' }));
  const printView = presentationFor(print);
  assert.equal(printView.severity, 'error');
  assert.ok(printView.actions.some((action) => action.href === '/print-config?tab=records'));
  assert.doesNotMatch(printView.message, /未保存|暂时无法确认/);
});
