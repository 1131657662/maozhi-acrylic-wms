import { strict as assert } from 'node:assert';
import test from 'node:test';
import { z } from 'zod';
import { parseResponse } from '../src/api/client';
import { ApiError, presentationFor } from '../src/api/errors';
import { errorUi } from '../src/text';

const schema = z.object({ ok: z.boolean() });
const okSchema = z.object({ status: z.string() });
const envelope = (code: string, message: string, data: unknown, traceId = 'trace-er03') =>
  JSON.stringify({ code, message, data, traceId });

async function parseFailure(
  path: string,
  status: number,
  message: string,
  data: unknown,
): Promise<ApiError> {
  try {
    await parseResponse(path, schema, new Response(envelope('OUTBOUND_SETTLE_BLOCKED', message, data), { status }), true);
  } catch (error) {
    if (error instanceof ApiError) return error;
    throw error;
  }
  throw new Error('预期 409 OUTBOUND_SETTLE_BLOCKED，但响应被当作成功');
}

const pending = (over: Record<string, unknown>) => ({ kind: 'pending_item', ...over });

async function settleFailure(
  blockers: Record<string, unknown>[],
  extra: { total?: number; truncated?: boolean; serverMessage?: string } = {},
  path = '/outbound/o-er03/short-close',
): Promise<ApiError> {
  const data = { blockers, total: extra.total ?? blockers.length, truncated: extra.truncated ?? false };
  return parseFailure(path, 409, extra.serverMessage ?? '本单尚有未处理完的装车或趟次事项', data);
}

test('R1/ER-03 已归行且有确认实发依据的历史记录不再触发结单错误：成功响应不抛错，Web 不虚构待归行历史', async () => {
  // 与 t48 后端联动：短关/完成/更正自动结单在“已归行且随趟确认实发”正常成功时，Web 只按成功响应处理，不产生结单阻断。
  for (const [path, status] of [
    ['/outbound/o-er03/short-close', 'short_closed'],
    ['/outbound/o-er03/complete', 'confirmed'],
    ['/outbound/o-er03/corrections', 'confirmed'],
  ] as const) {
    const ok = await parseResponse(
      path,
      okSchema,
      new Response(envelope('OK', '成功', { status }), { status: 200 }),
      true,
    );
    assert.equal(ok.status, status);
  }

  // 第一趟 006 的历史归行已被后端排除；仅第二趟仍真实未处理时，只展示第二趟真实阻断，不虚构第一趟/历史待归行。
  const remaining = await settleFailure([
    pending({
      tripNo: 2,
      productName: '腈纶 006',
      packages: 1,
      weightGrams: 300_000,
      pendingState: 'pending',
      tripStatus: 'loading',
      actionRequired: 'assign_or_revoke',
    }),
  ]);
  assert.equal(remaining.code, 'OUTBOUND_SETTLE_BLOCKED');
  assert.equal(remaining.outcome, 'rejected');
  assert.match(remaining.presentation.reason, /第 2 趟的“腈纶 006”还有待归行货物，请先改计划归行或撤回/);
  assert.doesNotMatch(remaining.presentation.reason, /第 1 趟|已确认|历史记录/);
  assert.doesNotMatch(remaining.message, /未保存|不会重复|暂时无法确认/);
});

test('R1/ER-03 已确认/已取消/无法关联有效趟的异常待归行：只提示停止自助并联系管理员核对，不显示不可执行的归行/撤回', async () => {
  // 即使服务端 message 仍是旧口径，Web 也按结构化 blocker（actionRequired/tripStatus）呈现，不照抄不可执行指引。
  const confirmed = await settleFailure(
    [
      pending({
        tripId: 'trip-1',
        tripNo: 1,
        productName: '腈纶 006',
        packages: 1,
        weightGrams: 300_000,
        pendingState: 'assigned',
        tripStatus: 'confirmed',
        actionRequired: 'manual_review',
      }),
    ],
    { serverMessage: '第 1 趟有 1 条待归行，请先归行或撤回' },
  );
  assert.equal(confirmed.code, 'OUTBOUND_SETTLE_BLOCKED');
  assert.equal(confirmed.category, 'document_state');
  assert.equal(confirmed.outcome, 'rejected');
  assert.equal(confirmed.isWrite, true);
  assert.equal(confirmed.presentation.title, '本单还有未处理完的趟次或装车记录');
  assert.match(
    confirmed.presentation.reason,
    /第 1 趟已确认，但该趟的“腈纶 006”仍有待归行记录无法匹配本趟确认实发，请联系管理员核对处理/,
  );
  assert.match(confirmed.presentation.reason, /本次操作未执行，请联系管理员核对处理后再结单。/);
  assert.doesNotMatch(confirmed.presentation.reason, /撤回|请先.*归行|归行或撤回|请先.*确认本趟|请先.*取消该趟/);
  assert.doesNotMatch(confirmed.message, /请先归行或撤回|trace-er03|OUTBOUND_SETTLE_BLOCKED|\/outbound\/o-er03\/short-close/);
  assert.ok(confirmed.message.includes(confirmed.presentation.title));
  assert.ok(confirmed.message.includes(confirmed.presentation.reason));
  assert.ok(confirmed.presentation.actions.some((action) => action.href === '/outbound/o-er03'));
  // 页内 RequestError 与全局 ErrorNotifications 共用同一呈现（标题/原因/级别/结果一致）。
  const viaFor = presentationFor(confirmed);
  assert.equal(viaFor.title, confirmed.presentation.title);
  assert.equal(viaFor.reason, confirmed.presentation.reason);
  assert.equal(viaFor.severity, confirmed.severity);
  assert.equal(viaFor.outcome, 'rejected');
  assert.equal(presentationFor(confirmed, { isAdmin: true }).reason, confirmed.presentation.reason);
  assert.equal(JSON.stringify(errorUi).includes('归行或撤回'), false);

  const cancelled = await settleFailure([
    pending({
      tripNo: 2,
      productName: '腈纶毛条',
      pendingState: 'pending',
      tripStatus: 'cancelled',
      actionRequired: 'manual_review',
    }),
  ]);
  assert.match(
    cancelled.presentation.reason,
    /第 2 趟已取消，但该趟的“腈纶毛条”仍有待归行记录未清理，请联系管理员核对处理/,
  );
  assert.match(cancelled.presentation.reason, /本次操作未执行，请联系管理员核对处理后再结单。/);
  assert.doesNotMatch(cancelled.presentation.reason, /撤回|请先.*归行|归行或撤回|确认本趟/);

  const orphan = await settleFailure([
    pending({ productName: '腈纶 006', pendingState: 'assigned', actionRequired: 'manual_review' }),
  ]);
  assert.match(orphan.presentation.reason, /有“腈纶 006”的待归行记录无法关联有效趟次，请联系管理员核对处理/);
  assert.match(orphan.presentation.reason, /本次操作未执行，请联系管理员核对处理后再结单。/);
  assert.doesNotMatch(orphan.presentation.reason, /第 \d+ 趟|撤回|请先.*归行|归行或撤回/);

  const unknownState = await settleFailure([
    pending({ tripNo: 4, productName: '腈纶 006', pendingState: 'pending', actionRequired: 'manual_review' }),
  ]);
  assert.match(
    unknownState.presentation.reason,
    /第 4 趟的“腈纶 006”有待归行记录无法确认处理状态，请停止自助操作并联系管理员核对处理/,
  );
  assert.match(unknownState.presentation.reason, /本次操作未执行，请联系管理员核对处理后再结单。/);
  assert.doesNotMatch(unknownState.presentation.reason, /撤回|请先.*归行|归行或撤回/);
});

test('R1/ER-03 活动趟真正未处理：未归行→改计划归行或撤回，已归行未确认实发→确认本趟或撤回；缺失新字段时保守不编造操作', async () => {
  const assign = await settleFailure([
    pending({
      tripNo: 3,
      productName: '腈纶毛条 A',
      packages: 1,
      weightGrams: 302_500,
      pendingState: 'pending',
      tripStatus: 'loading',
      actionRequired: 'assign_or_revoke',
    }),
  ]);
  assert.match(assign.presentation.reason, /第 3 趟的“腈纶毛条 A”还有待归行货物，请先改计划归行或撤回/);
  assert.match(assign.presentation.reason, /本次操作未执行，请先处理后再结单。/);
  assert.doesNotMatch(assign.presentation.reason, /联系管理员核对处理后再结单|请先归行或撤回/);
  assert.equal(assign.outcome, 'rejected');

  const confirm = await settleFailure(
    [
      pending({
        tripNo: 2,
        productName: '腈纶 006',
        packages: 1,
        weightGrams: 300_000,
        pendingState: 'assigned',
        tripStatus: 'weight_pending',
        actionRequired: 'confirm_or_revoke',
      }),
    ],
    {},
    '/outbound/o-er03/complete',
  );
  assert.match(confirm.presentation.reason, /第 2 趟的“腈纶 006”已归行但尚未确认实发，请先确认本趟或撤回/);
  assert.match(confirm.presentation.reason, /本次操作未执行，请先处理后再结单。/);
  assert.doesNotMatch(confirm.presentation.reason, /联系管理员核对处理后再结单|请先归行或撤回|未保存|不会重复/);
  assert.ok(confirm.presentation.actions.some((action) => action.href === '/outbound/o-er03'));

  // 旧报文没有 actionRequired 但活动趟状态明确：按待归行记录状态推导可执行动作。
  const derivedPending = await settleFailure([
    pending({ tripNo: 5, productName: '腈纶毛条 B', pendingState: 'pending', tripStatus: 'loading' }),
  ]);
  assert.match(derivedPending.presentation.reason, /第 5 趟的“腈纶毛条 B”还有待归行货物，请先改计划归行或撤回/);
  const derivedAssigned = await settleFailure([
    pending({ tripNo: 6, productName: '腈纶毛条 B', pendingState: 'assigned', tripStatus: 'weight_pending' }),
  ]);
  assert.match(derivedAssigned.presentation.reason, /第 6 趟的“腈纶毛条 B”已归行但尚未确认实发，请先确认本趟或撤回/);

  // 旧报文完全缺少新字段（无法确认处理状态/趟状态）：不能默认说“请先归行或撤回”，改中性人工核对。
  const legacyNoMeta = await settleFailure([
    pending({ tripNo: 5, productName: '腈纶毛条 B', packages: 1, weightGrams: 300_000 }),
  ]);
  assert.match(
    legacyNoMeta.presentation.reason,
    /第 5 趟的“腈纶毛条 B”有待归行记录无法确认处理状态，请停止自助操作并联系管理员核对处理/,
  );
  assert.match(legacyNoMeta.presentation.reason, /本次操作未执行，请联系管理员核对处理后再结单。/);
  assert.doesNotMatch(legacyNoMeta.presentation.reason, /请先.*归行|请先.*撤回|归行或撤回|请先处理后再结单/);
});

test('R1/ER-03 其它阻断 kind 动作保持；混合/截断不隐藏阻断，含人工核对时结尾提示联系管理员', async () => {
  const others = await settleFailure([
    { kind: 'active_trip', tripNo: 1, status: 'loading', packages: 2, weightGrams: 611_000 },
    { kind: 'trip_draft', tripNo: 3, productName: '腈纶 006', lineNo: 2, packages: 1, weightGrams: 300_000 },
    { kind: 'work_item', productName: '腈纶 032', packages: 1, weightGrams: 300_000, barcode: 'SYN-032' },
    { kind: 'open_session' },
  ]);
  const reason = others.presentation.reason;
  assert.match(reason, /第 1 趟仍在装车（已录 2 包 \/ 0\.6110 吨），请先确认或取消该趟/);
  assert.match(reason, /第 3 趟的“腈纶 006”还有未提交的装车草稿，请先处理或清除该行草稿/);
  assert.match(reason, /“腈纶 032” 还有未处理的装车记录，请先确认或撤回/);
  assert.match(reason, /还有未结束的装车作业，请先完成本趟或撤回/);
  assert.match(reason, /本次操作未执行，请先处理后再结单。/);
  assert.doesNotMatch(reason, /联系管理员核对处理后再结单/);

  const weightPending = await settleFailure([
    { kind: 'active_trip', tripNo: 7, status: 'weight_pending', packages: 0, weightGrams: 0 },
  ]);
  assert.match(weightPending.presentation.reason, /第 7 趟待补重量，请先确认或取消该趟/);

  // 混合：已确认趟异常（人工核对，不可自助撤回）与活动趟真正未处理并存 —— 两项都展示，不隐藏阻断。
  const mixed = await settleFailure([
    pending({
      tripNo: 1,
      productName: '腈纶 006',
      pendingState: 'assigned',
      tripStatus: 'confirmed',
      actionRequired: 'manual_review',
    }),
    pending({
      tripNo: 4,
      productName: '腈纶 032',
      pendingState: 'pending',
      tripStatus: 'loading',
      actionRequired: 'assign_or_revoke',
    }),
  ]);
  assert.match(
    mixed.presentation.reason,
    /第 1 趟已确认，但该趟的“腈纶 006”仍有待归行记录无法匹配本趟确认实发，请联系管理员核对处理/,
  );
  assert.match(mixed.presentation.reason, /第 4 趟的“腈纶 032”还有待归行货物，请先改计划归行或撤回/);
  assert.match(mixed.presentation.reason, /本次操作未执行，请联系管理员核对处理后再结单。/);
  assert.doesNotMatch(mixed.presentation.reason, /请先处理后再结单/);

  // 截断：总 25 条仅带 5 条 blocker，只描述前 4 条但仍明确告知未列出的数量，不隐藏阻断总量。
  const many = Array.from({ length: 5 }, (_, index) =>
    pending({
      tripNo: index + 1,
      productName: `腈纶 ${String(index + 1).padStart(3, '0')}`,
      pendingState: 'pending',
      tripStatus: 'loading',
      actionRequired: 'assign_or_revoke',
    }),
  );
  const truncated = await settleFailure(many, { total: 25, truncated: true });
  assert.match(truncated.presentation.reason, /另有 21 条未处理记录未列出（共 25 条）。/);
  assert.match(truncated.presentation.reason, /第 1 趟/);
  assert.match(truncated.presentation.reason, /第 4 趟/);
  assert.doesNotMatch(truncated.presentation.reason, /第 5 趟/);
  assert.match(truncated.presentation.reason, /本次操作未执行，请先处理后再结单。/);

  // 第 5 条（未列出）恰是人工核对项时，仍按人工核对告知结尾并给出未列出数量，不把管理员事项藏成自助可处理。
  const hiddenManual = await settleFailure(
    [
      ...Array.from({ length: 4 }, (_, index) => ({
        kind: 'active_trip',
        tripNo: index + 1,
        status: 'loading',
        packages: 1,
        weightGrams: 300_000,
      })),
      pending({
        tripNo: 9,
        productName: '腈纶 006',
        pendingState: 'assigned',
        tripStatus: 'confirmed',
        actionRequired: 'manual_review',
      }),
    ],
    { total: 5, truncated: false },
  );
  assert.match(hiddenManual.presentation.reason, /另有 1 条未处理记录未列出（共 5 条）。/);
  assert.match(hiddenManual.presentation.reason, /本次操作未执行，请联系管理员核对处理后再结单。/);
  assert.doesNotMatch(hiddenManual.presentation.reason, /请先处理后再结单/);
});
