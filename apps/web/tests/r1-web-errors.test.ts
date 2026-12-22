import { strict as assert } from 'node:assert';
import test from 'node:test';
import { z } from 'zod';
import { API_ERROR_CODES } from '@wms/contracts';
import { isWriteRequest, parseResponse, request } from '../src/api/client';
import { ApiError, safeBusinessReason, presentationFor } from '../src/api/errors';
import { onRequestError } from '../src/api/error-events';

const schema = z.object({ ok: z.boolean() });
const envelope = (code: string, message: string, data: unknown = null, traceId = 'trace-secret-1') =>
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

test('R1/F25·F26 写请求保留稳定业务码与结果分类：关账/盘点暂停/件重不足/上一趟不再落入通用 409', async () => {
  const period = await failure('/outbound/order-1/confirm', 409, envelope('PERIOD_CLOSED', '所属月份已关账', { period: '2026-12' }));
  assert.equal(period.code, 'PERIOD_CLOSED');
  assert.equal(period.outcome, 'rejected');
  assert.equal(period.category, 'period');
  assert.equal(period.severity, 'error');
  assert.equal(period.presentation.title, '该月份已关账');
  assert.match(period.presentation.reason, /2026-12/);
  assert.match(period.presentation.reason, /本次操作未执行/);
  assert.doesNotMatch(period.message, /该单据已被修改|未保存|trace-secret-1/);
  assert.ok(presentationFor(period, { isAdmin: true }).actions.some((action) => action.href === '/maintenance?tab=period'));
  assert.equal(presentationFor(period, { isAdmin: false }).actions.some((action) => action.kind === 'link'), false);

  const paused = await failure(
    '/inbound/in-1/confirm',
    409,
    envelope('WAREHOUSE_STOCKTAKE_PAUSED', '该仓库正在盘点', { stocktakeId: 'st-9', number: 'PD-20261220-0001' }),
  );
  assert.equal(paused.presentation.title, '仓库正在盘点');
  assert.match(paused.presentation.reason, /PD-20261220-0001/);
  assert.match(paused.presentation.reason, /本次操作未执行/);
  assert.ok(paused.presentation.actions.some((action) => action.href === '/stocktakes/st-9'));
  assert.doesNotMatch(paused.message, /\/stocktakes\/|未保存|该单据已被修改/);

  const bucket = await failure('/outbound/o-1/confirm', 409, envelope('INSUFFICIENT_BUCKET_STOCK', '所选件重桶库存不足'));
  assert.equal(bucket.presentation.title, '所选单件重量的库存不足');
  assert.equal(bucket.outcome, 'rejected');
  assert.equal(bucket.category, 'bucket');
  assert.doesNotMatch(bucket.message, /未保存|未提交成功|不会重复|该单据已被修改/);

  const trip = await failure('/outbound/o-1/trips', 409, envelope('TRIP_ALREADY_OPEN', '上一趟未完成', { tripNo: 2, orderId: 'o-1' }));
  assert.equal(trip.presentation.title, '上一趟尚未完成');
  assert.match(trip.presentation.reason, /第 2 趟/);
  assert.ok(trip.presentation.actions.some((action) => action.href === '/outbound/o-1'));
});

test('R1/F25 写请求未知结果：TRANSACTION_OUTCOME_UNKNOWN / INTERNAL_ERROR / 非法 2xx 均不承诺未保存或不会重复', async () => {
  const outcomeUnknown = await failure(
    '/outbound/o-2/confirm',
    500,
    envelope('TRANSACTION_OUTCOME_UNKNOWN', '处理结果待核实，请先查看单据状态，再使用原请求重试', null, 'trace-secret-1'),
  );
  assert.equal(outcomeUnknown.code, API_ERROR_CODES.TRANSACTION_OUTCOME_UNKNOWN);
  assert.equal(outcomeUnknown.outcome, 'unknown');
  assert.equal(outcomeUnknown.isWrite, true);
  assert.equal(outcomeUnknown.presentation.title, '操作结果暂时无法确认');
  assert.equal(outcomeUnknown.severity, 'warning');
  assert.match(outcomeUnknown.presentation.reason, /可能已生效，也可能尚未生效/);
  assert.ok(outcomeUnknown.presentation.actions.some((action) => action.href === '/outbound/o-2'));
  assert.ok(outcomeUnknown.presentation.actions.some((action) => action.href === '/audit'));
  for (const banned of ['未保存', '未提交成功', '不会重复', '可重试', '原请求'])
    assert.equal(outcomeUnknown.message.includes(banned), false, `未知结果不得出现：${banned}`);
  assert.doesNotMatch(outcomeUnknown.message, /trace-secret-1|TRANSACTION_OUTCOME_UNKNOWN|\/outbound\/o-2/);

  const internal = await failure('/inbound/i-2/confirm', 500, envelope('INTERNAL_ERROR', 'SQL stack at /app/x.ts'));
  assert.equal(internal.outcome, 'unknown');
  assert.equal(internal.presentation.title, '操作结果暂时无法确认');
  assert.doesNotMatch(internal.message, /未保存|SQL|stack|\/app/);

  // 2xx 但业务体不合法：写请求=未知结果，读请求=读取失败。
  let badBody: ApiError | undefined;
  try {
    await parseResponse('/outbound/o-2/confirm', schema, new Response(envelope('OK', '成功', { wrong: true }), { status: 200 }), true);
  } catch (error) {
    badBody = error as ApiError;
  }
  assert.ok(badBody);
  assert.equal(badBody!.code, API_ERROR_CODES.CLIENT_RESPONSE_INVALID);
  assert.equal(badBody!.outcome, 'unknown');
  assert.equal(badBody!.presentation.title, '操作结果暂时无法确认');
  let badRead: ApiError | undefined;
  try {
    await parseResponse('/outbound/o-2', schema, new Response(envelope('OK', '成功', { wrong: true }), { status: 200 }), false);
  } catch (error) {
    badRead = error as ApiError;
  }
  assert.ok(badRead);
  assert.equal(badRead!.outcome, undefined);
  assert.equal(badRead!.presentation.readFailure, true);
  assert.equal(badRead!.kind, 'DATA_INVALID');
});

test('R1/F25·F26 已登记打印/导出/批量错误与未知码中性兜底（不显示原始码/异常）', async () => {
  const job = await failure('/print/jobs', 502, envelope('PRINT_JOB_FAILED', '打印失败', { jobId: 'job-1', jobNo: 'DY-20261220-0001' }));
  assert.equal(job.outcome, 'rejected');
  assert.equal(job.presentation.title, '打印文件未生成');
  assert.match(job.presentation.reason, /DY-20261220-0001/);
  assert.doesNotMatch(job.message, /未保存|暂时无法确认|job-1/);
  assert.ok(job.presentation.actions.some((action) => action.href === '/print-config?tab=records'));

  const billing = await failure('/print/jobs', 422, envelope('PRINT_BILLING_NOT_AVAILABLE', '计费账单打印尚未开放'));
  assert.equal(billing.outcome, 'rejected');
  assert.equal(billing.severity, 'info');
  assert.match(billing.presentation.title, /计费账单打印暂未开通/);

  const busy = await failure('/web/exports', 409, envelope('EXPORT_BUSY', '已有导出正在生成'));
  assert.equal(busy.presentation.title, '已有导出正在生成');
  assert.equal(busy.severity, 'warning');
  const changed = await failure('/web/exports', 409, envelope('EXPORT_VIEW_CHANGED', '所选范围不在当前筛选'));
  assert.equal(changed.presentation.title, '导出范围已变化');
  assert.ok(changed.presentation.actions.some((action) => action.kind === 'refresh'));
  const expired = await failure('/web/exports/job-1/file', 404, envelope('EXPORT_EXPIRED', '导出文件已过期'));
  assert.match(expired.presentation.title, /导出文件不存在或已过期/);

  const unknown409 = await failure('/inbound/i-1/confirm', 409, envelope('SOME_FUTURE_BUSINESS_CODE', '内部路径 /x/secret 已变化'));
  assert.equal(unknown409.code, 'SOME_FUTURE_BUSINESS_CODE');
  assert.equal(unknown409.outcome, 'rejected');
  assert.equal(unknown409.presentation.title, '本次操作未执行');
  assert.doesNotMatch(unknown409.message, /该单据已被修改|SOME_FUTURE_BUSINESS_CODE|\/x\/secret|未保存/);
});

test('R1/F25·F26 校验字段安全过滤 + OUTBOUND_SETTLE_BLOCKED 指出待处理趟次/货物且不误报未保存', async () => {
  const validation = await failure(
    '/inbound',
    422,
    envelope('VALIDATION_ERROR', '请求填写内容或格式不正确', {
      fields: [
        { path: ['lines', 0, 'weightGrams'], message: '重量必须为正十进制 kg' },
        { path: ['lines', 1, 'memo'], message: 'SQL stack /secret' },
      ],
    }),
  );
  assert.equal(validation.presentation.title, '填写内容需要检查');
  assert.equal(validation.presentation.reason, '部分填写内容不符合要求，本次操作未执行。请检查标红内容后重试。');
  assert.deepEqual(validation.fields[0], { path: ['lines', 0, 'weightGrams'], message: '重量必须为正十进制 千克' });
  assert.deepEqual(validation.fields[1], { path: ['lines', 1, 'memo'], message: '请检查此项填写内容' });

  const settle = await failure(
    '/outbound/o-3/complete',
    409,
    envelope('OUTBOUND_SETTLE_BLOCKED', '本单尚有未处理完的装车或趟次事项', {
      blockers: [
        { kind: 'active_trip', tripNo: 2, status: 'weight_pending', packages: 3, weightGrams: 900_000 },
        {
          kind: 'pending_item',
          tripNo: 3,
          productName: '腈纶毛条 A',
          packages: 1,
          weightGrams: 302_500,
          pendingState: 'pending',
          tripStatus: 'loading',
          actionRequired: 'assign_or_revoke',
        },
      ],
      total: 2,
      truncated: false,
    }),
  );
  assert.equal(settle.code, 'OUTBOUND_SETTLE_BLOCKED');
  assert.equal(settle.category, 'document_state');
  assert.equal(settle.outcome, 'rejected');
  assert.match(settle.presentation.title, /未处理完的趟次或装车记录/);
  assert.match(settle.presentation.reason, /第 2 趟待补重量/);
  assert.match(settle.presentation.reason, /3 包 \/ 0\.9000 吨/);
  assert.match(settle.presentation.reason, /第 3 趟/);
  assert.match(settle.presentation.reason, /腈纶毛条 A/);
  assert.match(settle.presentation.reason, /待归行/);
  assert.match(settle.presentation.reason, /请先改计划归行或撤回/);
  assert.match(settle.presentation.reason, /本次操作未执行，请先处理后再结单。/);
  assert.match(settle.presentation.reason, /本次操作未执行/);
  assert.doesNotMatch(settle.message, /还有待归行货物，请先归行或撤回|未保存|暂时无法确认|不会重复/);
  assert.ok(settle.presentation.actions.some((action) => action.href === '/outbound/o-3'));

  const payload = await failure('/inbound', 413, 'payload too large raw text');
  assert.equal(payload.code, API_ERROR_CODES.PAYLOAD_TOO_LARGE);
  assert.equal(payload.message, '本次提交内容过大，未提交；已填写的内容仍在，请适当精简后重试。');
  assert.equal(payload.presentation.reason, '');
  assert.doesNotMatch(payload.message, /分批提交|payload too large/);
});

test('R1/F25 客户端超时/断网/5xx/非法响应：写=结果未知并进入全局事件，读=读取失败不触发写事件', async (t) => {
  const events: ApiError[] = [];
  const off = onRequestError((error) => events.push(error));
  try {
    t.mock.method(globalThis, 'fetch', async () => {
      throw new DOMException('timeout', 'TimeoutError');
    });
    await assert.rejects(
      request('/outbound/o-1/confirm', schema, { method: 'POST', body: '{}' }),
      (error: unknown) =>
        error instanceof ApiError &&
        error.code === API_ERROR_CODES.CLIENT_TIMEOUT &&
        error.outcome === 'unknown' &&
        error.isWrite &&
        error.presentation.title === '操作结果暂时无法确认' &&
        !/未完成|未保存|未提交成功|不会重复/.test(error.message),
    );
    assert.equal(events.length, 1);
    assert.equal(events[0]!.code, API_ERROR_CODES.CLIENT_TIMEOUT);
    t.mock.restoreAll();

    t.mock.method(globalThis, 'fetch', async () => {
      throw new TypeError('Failed to fetch');
    });
    await assert.rejects(
      request('/inbound/i-1', schema),
      (error: unknown) =>
        error instanceof ApiError &&
        error.code === API_ERROR_CODES.CLIENT_NETWORK &&
        error.outcome === undefined &&
        error.presentation.readFailure === true &&
        !/未保存|未提交成功/.test(error.message),
    );
    assert.equal(events.length, 1);
    t.mock.restoreAll();

    t.mock.method(
      globalThis,
      'fetch',
      async () =>
        new Response(JSON.stringify({ code: 'INTERNAL_ERROR', message: 'SQL stack', data: null, traceId: 't' }), {
          status: 500,
        }),
    );
    await assert.rejects(
      request('/outbound/o-1/confirm', schema, { method: 'POST', body: '{}' }),
      (error: unknown) =>
        error instanceof ApiError &&
        error.code === 'INTERNAL_ERROR' &&
        error.outcome === 'unknown' &&
        error.presentation.title === '操作结果暂时无法确认' &&
        !/SQL|未保存/.test(error.message),
    );
    await assert.rejects(
      request('/outbound/o-1', schema),
      (error: unknown) =>
        error instanceof ApiError && error.outcome === undefined && error.presentation.readFailure === true,
    );
    assert.equal(events.length, 2);
  } finally {
    off();
    t.mock.restoreAll();
  }
  assert.equal(isWriteRequest({ method: 'post' }), true);
  assert.equal(isWriteRequest({ method: 'HEAD' }), false);
  assert.equal(isWriteRequest({}), false);
});

test('R1/F26 严格安全筛选：保留业务中文原因（kg→千克），拒绝路径/编码/迁移号/数据库设置名/技术词', () => {
  assert.equal(safeBusinessReason('昵称不能为空', '兜底'), '昵称不能为空');
  assert.equal(safeBusinessReason('重量必须为正十进制 kg', '兜底'), '重量必须为正十进制 千克');
  assert.equal(safeBusinessReason('第 3 行：数量格式不正确', '兜底'), '第 3 行：数量格式不正确');
  for (const raw of [
    '请从 /stocktakes/123 处理',
    '数据库未应用 061 迁移',
    '需管理员开启 log_bin_trust_function_creators',
    '幂等键已用于不同请求',
    '事务回滚失败',
    '550e8400-e29b-41d4-a716-446655440000',
    'S0002 货主编码已停用',
    'weightGrams 字段不合法',
    '完成 50% 后继续',
    'SQL Error: secret',
  ])
    assert.equal(safeBusinessReason(raw, '兜底'), '兜底', `应拒绝：${raw}`);
});
