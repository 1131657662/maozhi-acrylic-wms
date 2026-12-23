import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { batchReverseCommandSchema, statementGenerateResponseSchema } from '@wms/contracts';

test('F22 后端批量撤销原因合同：空白/纯空格拒绝，有效原因 trim 后保存', () => {
  const command = (reason: string) => ({
    kind: 'inbound' as const,
    reason,
    items: [{ id: 'receipt-1', expectedToken: 'a'.repeat(64), key: randomUUID() }],
  });
  for (const blank of ['', ' ', '   ', '\t\n'])
    assert.equal(batchReverseCommandSchema.safeParse(command(blank)).success, false);
  const parsed = batchReverseCommandSchema.parse(command('  批量撤销误确认  '));
  assert.equal(parsed.reason, '批量撤销误确认');
});

test('F21 现有月单生成响应合同：单家失败/跳过也可带回逐户原因且无月单标识', () => {
  const response = statementGenerateResponseSchema.parse({
    items: [
      {
        ownerCode: 'R2-OWNER-B',
        ownerName: '第二货主',
        result: 'skipped',
        statementId: null,
        statementNo: null,
        version: null,
        reason: '本业务月无已确认收发，批量生成已跳过',
      },
      {
        ownerCode: 'R2-OWNER-C',
        ownerName: '第三货主',
        result: 'failed',
        statementId: null,
        statementNo: null,
        version: null,
        reason: '该货主月单生成失败',
      },
    ],
  });
  assert.deepEqual(
    response.items.map((item) => [item.ownerName, item.result, item.statementId, item.reason]),
    [
      ['第二货主', 'skipped', null, '本业务月无已确认收发，批量生成已跳过'],
      ['第三货主', 'failed', null, '该货主月单生成失败'],
    ],
  );
});
