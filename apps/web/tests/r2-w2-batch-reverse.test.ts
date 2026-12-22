import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { ApiError } from '../src/api/errors';
import {
  batchReverseFailureDisposition,
  isValidBatchReverseReason,
} from '../src/components/form-protection/batch-reverse-submission';
import { formCopy } from '../src/components/form-protection/copy';

const source = readFileSync(new URL('../src/components/BusinessList/batch-actions.tsx', import.meta.url), 'utf8');

function error(status: number, code: string): ApiError {
  return new ApiError('服务端说明', status, 'trace-w2', undefined, undefined, '/web/lifecycle/batch-reverse', {
    code,
    isWrite: true,
  });
}

test('F22 批量撤销原因前端先 trim 校验：空白与纯空格被拦截，有效原因可通过', () => {
  for (const blank of ['', ' ', '   ', '\t\n  ']) assert.equal(isValidBatchReverseReason(blank), false);
  assert.equal(isValidBatchReverseReason(' 批量撤销误确认 '), true);
  assert.equal(isValidBatchReverseReason('误确认'), true);
  assert.equal(source.includes('isValidBatchReverseReason(reason)'), true);
  assert.equal(source.includes('reasonError'), true);
  assert.equal(source.includes('status={reasonError'), true);
});

test('F22 明确拒绝释放 pendingCommand；结果未知/无依据异常保留原键原正文且锁住原因与日期', () => {
  for (const rejected of [
    error(422, 'VALIDATION_ERROR'),
    error(403, 'ROLE_NOT_ALLOWED'),
    error(409, 'DOWNSTREAM_DEPENDENCY'),
    error(409, 'STOCK_EVIDENCE_MISMATCH'),
  ])
    assert.equal(batchReverseFailureDisposition(rejected), 'released', `${rejected.status}/${rejected.code}`);
  for (const unknown of [
    error(500, 'TRANSACTION_OUTCOME_UNKNOWN'),
    error(500, 'INTERNAL_ERROR'),
    error(408, 'CLIENT_TIMEOUT'),
    error(0, 'CLIENT_NETWORK'),
    error(200, 'CLIENT_RESPONSE_INVALID'),
    new Error('没有稳定三分结果'),
  ])
    assert.equal(batchReverseFailureDisposition(unknown), 'preserved');
});

test('F22 批量弹窗只在明确拒绝时重置 pending；未知保持原命令、输入禁用与关闭保护', () => {
  assert.equal(source.includes("batchReverseFailureDisposition(error) === 'released'"), true);
  assert.equal(source.includes('pendingCommand.current = null'), true);
  assert.equal(source.includes('pendingCommand.current ??='), true);
  assert.equal(source.includes('disabled={preserved || mutation.isPending}'), true);
  assert.equal(source.includes('mutation.isPending || preserved'), true);
  assert.equal(source.includes('setPreserved(true)'), true);
  assert.equal(source.includes('Boolean(pendingCommand.current) || mutation.isPending'), false);
  assert.equal(formCopy.batchReverseReasonRequired, '请填写批量撤销原因');
  assert.match(formCopy.batchReverseUnknownHint, /暂时无法确认/);
  assert.match(formCopy.batchReverseUnknownHint, /已保留本次提交内容/);
  for (const banned of ['未保存', '不会重复', '重试不会重复'])
    assert.equal(formCopy.batchReverseUnknownHint.includes(banned), false, `未知结果不得承诺：${banned}`);
});
