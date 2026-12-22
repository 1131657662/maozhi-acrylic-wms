import { test } from 'node:test';
import assert from 'node:assert/strict';
import { z } from 'zod';
import { request } from '../../web/src/api/client.ts';
import { ApiError, diagnosticPath } from '../../web/src/api/errors.ts';
import { onRequestError } from '../../web/src/api/error-events.ts';

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

test('R1 F25 Web 请求保留服务端稳定 code/HTTP status，不显示英文异常或堆栈（仅兼容 kind 辅助）', async (t) => {
  const schema = z.object({ saved: z.boolean() });
  for (const [status, kind] of [
    [401, 'UNAUTHORIZED'],
    [403, 'FORBIDDEN'],
    [404, 'NOT_FOUND'],
    [409, 'CONFLICT'],
    [422, 'VALIDATION'],
    [500, 'SERVER'],
    [502, 'UNAVAILABLE'],
    [503, 'UNAVAILABLE'],
    [504, 'TIMEOUT'],
  ] as const) {
    t.mock.method(globalThis, 'fetch', async () => new Response('SQL stack Unexpected token', { status }));
    await assert.rejects(request('/inbound/secret-id?token=secret', schema), (error: unknown) => {
      assert.ok(error instanceof ApiError);
      assert.equal(error.kind, kind);
      assert.doesNotMatch(error.message, /SQL|stack|token|\d{3}/);
      return true;
    });
    t.mock.restoreAll();
  }
  assert.equal(diagnosticPath('/inbound/123?token=secret'), '/inbound/:record');
});

test('R1 F25 读请求断网/超时/5xx 是读取失败，不提示未保存；写请求才进入统一错误事件', async (t) => {
  let received: ApiError | undefined;
  const receivedError = () => received;
  const unsubscribe = onRequestError((error) => {
    received = error;
  });
  try {
    // 读请求：断网/超时仍为 kind NETWORK/TIMEOUT，但 outcome 为空，不参与写结果三分。
    for (const [cause, kind, code] of [
      [new TypeError('Failed to fetch'), 'NETWORK', 'CLIENT_NETWORK'],
      [new DOMException('timeout', 'TimeoutError'), 'TIMEOUT', 'CLIENT_TIMEOUT'],
    ] as const) {
      t.mock.method(globalThis, 'fetch', async () => {
        throw cause;
      });
      await assert.rejects(
        request('/inbound', z.object({})),
        (error: unknown) =>
          error instanceof ApiError &&
          error.kind === kind &&
          error.code === code &&
          error.outcome === undefined &&
          !/未保存|未提交成功|不会重复/.test(error.message),
      );
      assert.equal(receivedError(), undefined, '读失败不进入全局写错误通知');
      t.mock.restoreAll();
    }
    // 写请求：超时/断网归结果未知，不承诺未保存或可安全重试，发出统一事件。
    for (const [cause, kind, code] of [
      [new TypeError('Failed to fetch'), 'NETWORK', 'CLIENT_NETWORK'],
      [new DOMException('timeout', 'TimeoutError'), 'TIMEOUT', 'CLIENT_TIMEOUT'],
    ] as const) {
      received = undefined;
      t.mock.method(globalThis, 'fetch', async () => {
        throw cause;
      });
      await assert.rejects(
        request('/inbound', z.object({}), { method: 'POST' }),
        (error: unknown) => {
          assert.ok(error instanceof ApiError);
          assert.equal(error.kind, kind);
          assert.equal(error.code, code);
          assert.equal(error.outcome, 'unknown');
          assert.equal(error.presentation.title, '操作结果暂时无法确认');
          assert.match(error.message, /可能已生效，也可能尚未生效/);
          assert.match(error.message, /核实前不要再次提交/);
          assert.doesNotMatch(error.message, /未保存|未提交成功|不会重复|可重试|本次操作未完成/);
          return true;
        },
      );
      assert.equal(receivedError()?.code, code);
      t.mock.restoreAll();
    }
    // 读请求 2xx 但响应体非法：读取失败（DATA_INVALID），不宣称未保存。
    t.mock.method(
      globalThis,
      'fetch',
      async () => json({ code: 'OK', message: '成功', data: { wrong: true }, traceId: 'trace' }),
    );
    await assert.rejects(
      request('/inbound', z.object({ saved: z.boolean() })),
      (error: unknown) => error instanceof ApiError && error.kind === 'DATA_INVALID' && error.outcome === undefined,
    );
    t.mock.restoreAll();
    // 写请求 2xx 但响应体非法：结果暂时无法确认（CLIENT_RESPONSE_INVALID），不得当“未保存”。
    t.mock.method(
      globalThis,
      'fetch',
      async () => json({ code: 'OK', message: '成功', data: { wrong: true }, traceId: 'trace' }),
    );
    await assert.rejects(
      request('/inbound', z.object({ saved: z.boolean() }), { method: 'POST' }),
      (error: unknown) =>
        error instanceof ApiError &&
        error.code === 'CLIENT_RESPONSE_INVALID' &&
        error.outcome === 'unknown' &&
        /操作结果暂时无法确认/.test(error.message) &&
        !/未保存|不会重复|未提交成功/.test(error.message),
    );
  } finally {
    unsubscribe();
  }
});

test('R1 F25/F26 422 只保留位置和安全中文原因，不泄漏原始异常/字段技术文本', () => {
  const legacy = new ApiError('第 1 行：重量必须为正十进制 kg', 422, '');
  assert.equal(legacy.presentation.title, '填写内容需要检查');
  assert.match(legacy.message, /重量必须为正十进制 千克/);
  assert.doesNotMatch(legacy.message, /kg|SQL|stack/);
  const error = new ApiError('Unexpected token', 422, 'trace', {
    fields: [{ path: ['lines', 0, 'weightGrams'], message: 'SQL stack' }],
  });
  assert.equal(error.presentation.title, '填写内容需要检查');
  assert.match(error.message, /填写内容需要检查|部分填写内容不符合要求/);
  assert.deepEqual(error.fields, [{ path: ['lines', 0, 'weightGrams'], message: '请检查此项填写内容' }]);
  assert.deepEqual(error.code, '');
});

test('R1 F26 恢复前提按稳定 code 映射，不再显示数据库设置名、不依赖路由/原文精确匹配', async (t) => {
  for (const [path, status, message, expectedCode] of [
    ['/maintenance/restores', 409, '需管理员开启 log_bin_trust_function_creators', 'RESTORE_TRIGGER_PREREQUISITE'],
    ['/maintenance/restores', 409, '恢复环境尚未准备就绪', 'RESTORE_TRIGGER_PREREQUISITE'],
    ['/maintenance/restores', 500, '需管理员开启 log_bin_trust_function_creators', 'INTERNAL_ERROR'],
  ] as const) {
    t.mock.method(
      globalThis,
      'fetch',
      async () => json({ code: expectedCode, message, data: null, traceId: 'trace' }, status),
    );
    await assert.rejects(request(path, z.object({}), { method: 'POST' }), (error: unknown) => {
      assert.ok(error instanceof ApiError);
      assert.equal(error.code, expectedCode);
      assert.doesNotMatch(error.message, /log_bin|需管理员开启/);
      if (expectedCode === 'RESTORE_TRIGGER_PREREQUISITE') {
        assert.equal(error.presentation.title, '暂时无法核验备份');
        assert.equal(error.outcome, 'rejected');
        assert.equal(error.category, 'maintenance');
        assert.match(error.message, /恢复环境尚未准备就绪/);
      } else {
        // 写请求 500 未明确未执行：未知结果，不承诺未保存。
        assert.equal(error.outcome, 'unknown');
        assert.match(error.message, /操作结果暂时无法确认/);
        assert.doesNotMatch(error.message, /未保存|不会重复|未提交成功/);
      }
      return true;
    });
    t.mock.restoreAll();
  }
});

test('R1 F25/F26 关键业务冲突按稳定 code 呈现真实原因与结果类型，不落入旧通用 409', async (t) => {
  const envelope = (code: string, message: string, data: unknown = null, status = 409) =>
    json({ code, message, data, traceId: 'trace' }, status);
  const cases: Array<{ code: string; message: string; data?: unknown; status?: number; outcome: 'rejected' | 'unknown'; title?: RegExp; text?: RegExp }> = [
    { code: 'TRANSACTION_OUTCOME_UNKNOWN', message: '处理结果待核实', status: 500, outcome: 'unknown', title: /操作结果暂时无法确认/, text: /可能已生效，也可能尚未生效/ },
    { code: 'INTERNAL_ERROR', message: '服务异常', status: 500, outcome: 'unknown', title: /操作结果暂时无法确认/, text: /查看相关单据|操作记录/ },
    { code: 'PERIOD_CLOSED', message: '所属月份 2026-11 已关账', data: { period: '2026-11' }, outcome: 'rejected', title: /该月份已关账/, text: /2026-11.*已关账.*本次操作未执行/ },
    { code: 'WAREHOUSE_STOCKTAKE_PAUSED', message: '仓库正在盘点', data: { number: 'PD-001', stocktakeId: '11111111-1111-4111-8111-111111111111' }, outcome: 'rejected', title: /仓库正在盘点/, text: /PD-001/ },
    { code: 'INSUFFICIENT_BUCKET_STOCK', message: '所选单件重量的库存不足', outcome: 'rejected', title: /所选单件重量的库存不足/, text: /可用件数不足/ },
    { code: 'ACTUAL_QUANTITY_INCOMPLETE', message: '实发不完整', status: 422, outcome: 'rejected', title: /实发数量需要核对/ },
    { code: 'TRIP_ALREADY_OPEN', message: '本单第 2 趟尚未确认或取消', data: { tripNo: 2, tripId: '22222222-2222-4222-8222-222222222222' }, outcome: 'rejected', title: /上一趟尚未完成/, text: /第 2 趟/ },
    { code: 'ROLE_NOT_ALLOWED', message: '无权限', status: 403, outcome: 'rejected', title: /没有执行此操作的权限/ },
    { code: 'PRINT_JOB_FAILED', message: '打印任务失败', data: { jobId: '33333333-3333-4333-8333-333333333333', jobNo: 'PR-001' }, status: 502, outcome: 'rejected', title: /打印文件未生成/, text: /PR-001/ },
    { code: 'PRINT_BILLING_NOT_AVAILABLE', message: '计费账单打印尚未开放', status: 422, outcome: 'rejected', title: /计费账单打印暂未开通/ },
    { code: 'EXPORT_BUSY', message: '已有导出在进行', outcome: 'rejected', title: /已有导出正在生成/ },
    { code: 'EXPORT_VIEW_CHANGED', message: '导出范围已变化', outcome: 'rejected', title: /导出范围已变化/ },
    { code: 'RESTORE_TRIGGER_PREREQUISITE', message: '恢复环境未就绪', outcome: 'rejected', title: /暂时无法核验备份/ },
    { code: 'SCHEMA_NOT_MIGRATED', message: '数据库未应用迁移 053', outcome: 'rejected', title: /该功能暂未就绪/, text: /升级/ },
  ];
  for (const entry of cases) {
    t.mock.method(
      globalThis,
      'fetch',
      async () => envelope(entry.code, entry.message, entry.data ?? null, entry.status ?? 409),
    );
    await assert.rejects(
      request('/outbound/o1/confirm', z.object({ ok: z.boolean() }), { method: 'POST' }),
      (error: unknown) => {
        assert.ok(error instanceof ApiError);
        assert.equal(error.code, entry.code);
        assert.equal(error.outcome, entry.outcome, entry.code);
        if (entry.title) assert.match(error.presentation.title, entry.title, entry.code);
        if (entry.text) assert.match(error.message, entry.text, entry.code);
        assert.doesNotMatch(error.message, /该单据已被修改|未提交成功|不会重复保存/);
        assert.doesNotMatch(error.message, /[0-9a-f]{8}-[0-9a-f-]{27}|traceId|\/api\/|SQL|stack/i);
        return true;
      },
    );
    t.mock.restoreAll();
  }
  // 未登记 409：中性兜底，不再误称“该单据已被修改”；未登记 5xx 写请求归未知结果。
  t.mock.method(globalThis, 'fetch', async () => envelope('SOME_NEW_CONFLICT', '新业务冲突说明'));
  await assert.rejects(
    request('/outbound/o1/confirm', z.object({}), { method: 'POST' }),
    (error: unknown) =>
      error instanceof ApiError &&
      error.code === 'SOME_NEW_CONFLICT' &&
      error.outcome === 'rejected' &&
      /本次操作未执行/.test(error.message) &&
      !/该单据已被修改/.test(error.message),
  );
  t.mock.restoreAll();
  t.mock.method(globalThis, 'fetch', async () => envelope('SOME_NEW_FAILURE', '内部异常', null, 500));
  await assert.rejects(
    request('/outbound/o1/confirm', z.object({}), { method: 'POST' }),
    (error: unknown) =>
      error instanceof ApiError &&
      error.code === 'SOME_NEW_FAILURE' &&
      error.outcome === 'unknown' &&
      /操作结果暂时无法确认/.test(error.message) &&
      !/未保存|不会重复/.test(error.message),
  );
});
