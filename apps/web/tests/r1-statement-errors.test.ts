import { strict as assert } from 'node:assert';
import test from 'node:test';
import { ApiError } from '../src/api/errors';
import { statementErrorMessage, statementVersionConflictHint } from '../src/features/statements/error-text';
import { statementCopy } from '../src/features/statements/copy';

const coded = (code: string, status = 409, message = '服务端说明') =>
  new ApiError(message, status, 'trace-secret', null, undefined, '/statements/1', { code, isWrite: true });

test('R1/F25·F26 月单版本冲突只认 STATEMENT_VERSION_CONFLICT；关账/盘点等其他 409 不再被当成版本冲突', () => {
  assert.equal(statementVersionConflictHint(coded('STATEMENT_VERSION_CONFLICT')), statementCopy.errors.versionConflictHint);
  assert.equal(statementVersionConflictHint(coded('PERIOD_CLOSED')), undefined);
  assert.equal(statementVersionConflictHint(coded('WAREHOUSE_STOCKTAKE_PAUSED')), undefined);
  assert.equal(statementVersionConflictHint(new ApiError('该单据已被修改，请刷新后重试', 409, '')), undefined);

  const period = coded('PERIOD_CLOSED', 409, 'SQL stack /statements/1');
  const periodText = statementErrorMessage(period);
  assert.match(periodText, /该月份已关账/);
  assert.match(periodText, /本次操作未执行/);
  assert.doesNotMatch(periodText, /月单已有新版本|该单据已被修改|SQL|trace-secret|\/statements\/1/);

  const missing = coded('STATEMENT_ORIGINAL_MISSING');
  assert.match(statementErrorMessage(missing), /原版月度对账单不存在或未保留/);
  assert.doesNotMatch(statementErrorMessage(missing), /未保存|不会重复/);
  assert.equal(statementVersionConflictHint(missing), undefined);
});

test('R1/F25·F26 月单未知 409 中性兜底、未知结果不承诺未保存；不直出服务端原文', () => {
  const unknownCode = coded('FUTURE_STATEMENT_CODE', 409, '内部路径 /x/secret 已变化');
  const text = statementErrorMessage(unknownCode);
  assert.match(text, /本次操作未执行/);
  assert.doesNotMatch(text, /secret|\/x\/|该单据已被修改|未保存/);

  const rawMessage = coded('STATEMENT_VERSION_CONFLICT', 409, 'SQL stack /x/secret');
  assert.doesNotMatch(statementErrorMessage(rawMessage), /SQL|stack|secret/);

  const unknownOutcome = coded('TRANSACTION_OUTCOME_UNKNOWN', 500, '处理结果待核实，请先查看单据状态');
  const outcomeText = statementErrorMessage(unknownOutcome);
  assert.match(outcomeText, /操作结果暂时无法确认/);
  assert.match(outcomeText, /查看/);
  for (const banned of ['未保存', '未提交成功', '不会重复', '可重试'])
    assert.equal(outcomeText.includes(banned), false, `未知结果不得出现：${banned}`);
  assert.equal(statementVersionConflictHint(unknownOutcome), undefined);
});
