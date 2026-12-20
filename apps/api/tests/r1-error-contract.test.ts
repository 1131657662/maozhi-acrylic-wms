import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import {
  API_ERROR_CODES,
  KNOWN_API_ERROR_CODES,
  categoryForCode,
  errorSpecFor,
  errorSpecs,
  isKnownErrorCode,
  outcomeForCode,
  periodOf,
  shanghaiToday,
  shiftPeriod,
} from '@wms/contracts';
import { publicErrorMessage } from '../src/middleware/http.ts';
import { numberingFixture, newPlan, origin } from './numbering-fixture.ts';

const forbidden = /幂等|Idempotency-Key|log_bin_trust|迁移\s*\d+|原请求|\/api\/|\/stocktakes\/|SQL|stack|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;

test('R1 F25/F26 错误合同：全量稳定码分类、三分结果语义与 B9/计费/导入/R1 新码覆盖', () => {
  const expectSpec = (
    code: string,
    category: string,
    outcome: string,
    severity: string,
  ) => {
    const spec = errorSpecFor(code);
    assert.ok(spec, code);
    assert.equal(spec.category, category, `${code} category`);
    assert.equal(spec.outcome, outcome, `${code} outcome`);
    assert.equal(spec.severity, severity, `${code} severity`);
  };
  expectSpec(API_ERROR_CODES.TRANSACTION_OUTCOME_UNKNOWN, 'unknown_outcome', 'unknown', 'warning');
  expectSpec(API_ERROR_CODES.INTERNAL_ERROR, 'server', 'unknown', 'warning');
  expectSpec(API_ERROR_CODES.CLIENT_TIMEOUT, 'timeout', 'unknown', 'warning');
  expectSpec(API_ERROR_CODES.CLIENT_NETWORK, 'network', 'unknown', 'warning');
  expectSpec(API_ERROR_CODES.CLIENT_RESPONSE_INVALID, 'unknown_outcome', 'unknown', 'warning');
  expectSpec(API_ERROR_CODES.PERIOD_CLOSED, 'period', 'rejected', 'error');
  expectSpec(API_ERROR_CODES.WAREHOUSE_STOCKTAKE_PAUSED, 'stocktake', 'rejected', 'error');
  expectSpec(API_ERROR_CODES.INSUFFICIENT_BUCKET_STOCK, 'bucket', 'rejected', 'error');
  expectSpec(API_ERROR_CODES.ACTUAL_QUANTITY_INCOMPLETE, 'quantity', 'rejected', 'error');
  expectSpec(API_ERROR_CODES.TRIP_ALREADY_OPEN, 'trip', 'rejected', 'error');
  expectSpec(API_ERROR_CODES.ROLE_NOT_ALLOWED, 'permission', 'rejected', 'error');
  expectSpec(API_ERROR_CODES.PRINT_JOB_FAILED, 'print', 'rejected', 'error');
  expectSpec(API_ERROR_CODES.PRINT_BILLING_NOT_AVAILABLE, 'billing', 'rejected', 'info');
  expectSpec(API_ERROR_CODES.EXPORT_BUSY, 'export', 'rejected', 'warning');
  expectSpec(API_ERROR_CODES.EXPORT_EXPIRED, 'export', 'rejected', 'warning');
  expectSpec(API_ERROR_CODES.ACCOUNT_LOCKED, 'auth', 'rejected', 'warning');
  for (const code of [
    'STOCKTAKE_OWNER_UNKNOWN',
    'STOCKTAKE_OWNER_CONFLICT',
    'OUTBOUND_SETTLE_BLOCKED',
    'STATEMENT_ORIGINAL_MISSING',
    'CORRECTION_NO_CHANGE',
    'CORRECTION_BUCKET_INVALID',
    'BUCKET_KEY_INVALID',
    'BUCKET_SCOPE_MISMATCH',
    'BUCKET_REQUIRED',
    'BUCKET_QUANTITY_MISMATCH',
    'BUCKET_NOT_ALLOWED',
    'BUCKET_GRADE_REQUIRES_BATCH',
    'PAYLOAD_TOO_LARGE',
  ] as const) {
    const spec = errorSpecFor(code);
    assert.ok(spec, code);
    assert.ok(['rejected', 'unknown'].includes(spec.outcome));
    assert.ok(['error', 'warning', 'info'].includes(spec.severity));
    assert.ok(isKnownErrorCode(code));
  }
  expectSpec('PRINT_TEMPLATE_NOT_PUBLISHED', 'print', 'rejected', 'error');
  expectSpec('BILLING_FEE_EVENT_PENDING', 'billing', 'rejected', 'error');
  expectSpec('BILLING_IDEMPOTENCY_BUSY', 'billing', 'rejected', 'warning');
  expectSpec('MASTER_IMPORT_CONFLICT', 'import', 'rejected', 'error');
  expectSpec('EXPORT_VIEW_CHANGED', 'export', 'rejected', 'error');
  expectSpec('STATEMENT_VERSION_CONFLICT', 'stale', 'rejected', 'error');
  expectSpec('CATALOG_TEMPLATE_STALE', 'import', 'rejected', 'error');
  // 源码可达稳定码全部有登记（核心/家族默认），不会落入“单据被修改”的旧 409 误归类。
  for (const code of KNOWN_API_ERROR_CODES) {
    const spec = errorSpecFor(code);
    assert.ok(spec, `${code} unregistered`);
    assert.ok(['rejected', 'unknown'].includes(spec.outcome), `${code} outcome`);
    assert.ok(['error', 'warning', 'info'].includes(spec.severity), `${code} severity`);
    assert.ok(Object.hasOwn(errorSpecs, code), `${code} missing errorSpecs entry`);
  }
  assert.equal(isKnownErrorCode('SOMETHING_TOTALLY_UNKNOWN'), false);
  assert.equal(errorSpecFor('SOMETHING_TOTALLY_UNKNOWN'), undefined);
  assert.equal(categoryForCode('SOMETHING_TOTALLY_UNKNOWN'), 'other');
  assert.equal(outcomeForCode('SOMETHING_TOTALLY_UNKNOWN'), 'rejected');
});

test('R1 F25/F26 后端安全文案：已知泄露全部改写，错误码/data/安全业务原因保留', () => {
  const safe = (code: string, message: string, data?: unknown) => {
    const result = publicErrorMessage(code, message, data);
    assert.ok(result.length > 0);
    assert.doesNotMatch(result, forbidden, `${code}: ${result}`);
    return result;
  };
  assert.equal(
    safe('TRANSACTION_OUTCOME_UNKNOWN', '处理结果待核实，请先查看单据状态，再使用原请求重试'),
    '处理结果待核实，请先查看单据状态和操作记录，确认后再处理',
  );
  for (const code of ['SCHEMA_NOT_MIGRATED', 'MASTER_IMPORT_NOT_READY']) {
    const message = safe(code, '数据库未应用 P3-0e 迁移（049），该功能暂不可用');
    assert.match(message, /暂未就绪/);
    assert.doesNotMatch(message, /049|迁移|P3/);
  }
  const restore = safe(
    'RESTORE_TRIGGER_PREREQUISITE',
    '需管理员开启 log_bin_trust_function_creators',
  );
  assert.match(restore, /恢复环境尚未准备就绪/);
  assert.doesNotMatch(restore, /log_bin/);

  const stocktake = safe(
    'WAREHOUSE_STOCKTAKE_PAUSED',
    '该仓库正在盘点 PD-001，暂停确认、调整、撤销与更正。请从“进行中盘点”进入 /stocktakes/123 处理。',
    { stocktakeId: '11111111-1111-4111-8111-111111111111', number: 'PD-001' },
  );
  assert.match(stocktake, /PD-001/);
  assert.match(stocktake, /本次操作未执行/);
  assert.doesNotMatch(stocktake, /11111111|\/stocktakes|进行中盘点/);

  const cycle = safe('CYCLE_COUNT_CELL_PAUSED', '请从「循环盘点」进入处理 /cycle-counts/9', {
    cycleCountId: '22222222-2222-4222-8222-222222222222',
    number: 'CC-001',
  });
  assert.match(cycle, /CC-001/);
  assert.doesNotMatch(cycle, /22222222/);
  assert.match(safe('CYCLE_COUNT_ACTIVE_EXISTS', '该仓库已有进行中的循环盘点 CC-002', { number: 'CC-002' }), /CC-002/);
  assert.match(
    safe('CYCLE_COUNT_WAREHOUSE_PAUSED', '该仓库正在全仓盘点 PD-002', { number: 'PD-002' }),
    /PD-002/,
  );

  const period = safe('PERIOD_CLOSED', '2026-11 已关账，不能新增或移动该月库存流水', { period: '2026-11' });
  assert.match(period, /2026-11/);
  assert.match(period, /已关账/);
  assert.match(period, /本次操作未执行/);
  assert.doesNotMatch(period, /库存流水|重开/);

  for (const [code, old] of [
    ['IDEMPOTENCY_CONFLICT', '幂等键已用于不同请求'],
    ['BILLING_IDEMPOTENCY_REQUIRED', '写请求必须携带有效的幂等键（Idempotency-Key）'],
    ['NOT_FOUND', '未找到上传结果，请使用原文件与原幂等键重试'],
    ['CYCLE_COUNT_CHANGE_MISMATCH', '差异行数变化，操作已回滚'],
    ['STOCKTAKE_CHANGE_MISMATCH', '差异行数变化，操作已回滚'],
  ] as const) {
    const message = safe(code, old);
    assert.doesNotMatch(message, /幂等|Idempotency|回滚/);
  }
  const raw = safe(
    'SOME_UNKNOWN_CODE',
    'TypeError: cannot read x at /api/v1/outbound/11111111-1111-4111-8111-111111111111 SQL stack',
  );
  assert.equal(raw, '本次操作未执行，请核对相关内容后重试');
  // 安全业务原因保持原文，不因安全兜底丢失具体下一步提示。
  const insufficient = '所选件重桶库存不足，请刷新可用量后重试';
  assert.equal(publicErrorMessage('INSUFFICIENT_BUCKET_STOCK', insufficient), insufficient);
});

test('R1 F25/F26 真实 HTTP：幂等冲突与关账冲突保留稳定 code/data 与安全中文 message', async () => {
  const c = await numberingFixture();
  try {
    const post = (path: string, input: object, key = randomUUID()) =>
      c.web.post(`/api/v1${path}`).set('Origin', origin).set('Idempotency-Key', key).send(input);
    const key = randomUUID();
    const created = await post('/outbound', newPlan(), key).expect(200);
    const createdId = created.body.data.id as string;
    const conflict = await post('/outbound', { ...newPlan(), vehicleNo: 'NUMBER-TEST-2' }, key);
    assert.equal(conflict.status, 409);
    assert.equal(conflict.body.code, 'IDEMPOTENCY_CONFLICT');
    assert.equal(
      conflict.body.message,
      '同一操作已提交过不同内容，本次操作未执行，请先核对相关记录后再处理',
    );
    assert.doesNotMatch(String(conflict.body.message), /幂等|Idempotency/);
    // 同键不同正文不产生第二个计划。
    const count = await c.db.get('SELECT COUNT(*) AS n FROM outbound_orders WHERE id=?', [createdId]);
    assert.equal(Number(count?.n), 1);

    const target = shiftPeriod(periodOf(shanghaiToday()), -1);
    await post(`/accounting-periods/${target}/close`, {}).expect(200);
    const closed = await post('/outbound', { ...newPlan(), businessDate: `${target}-05` });
    assert.equal(closed.status, 409);
    assert.equal(closed.body.code, 'PERIOD_CLOSED');
    assert.equal(closed.body.data.period, target);
    assert.equal(
      closed.body.message,
      `所属月份 ${target} 已关账，本次操作未执行。确需补记，请联系管理员核实处理。`,
    );
    assert.doesNotMatch(String(closed.body.message), forbidden);
  } finally {
    await c.dispose();
  }
});
