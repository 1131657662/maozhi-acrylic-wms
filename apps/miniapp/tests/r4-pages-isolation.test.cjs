const { test, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const { STORAGE_KEYS } = require('../utils/constants');
const pending = require('../utils/pending-action');
const workClient = require('../utils/work-client');
const pendingRelease = require('../utils/pending-release');
const { newUuid } = require('../utils/uuid');
const {
  ITEM_OLD,
  createServer,
  flush,
  setupPage,
  modalCalls,
} = require('./r4-harness.cjs');

afterEach(() => {
  pending.clearPendingAction();
  delete global.wx;
  delete global.Page;
});

function navigateCalls(env) {
  return env.calls.filter((call) => call.kind === 'navigateTo');
}

test('R4 手输页 reconfirm 后旧输入隔离：确认解除并绑定新趟后旧手输内容/草稿清空，直接提交不发新趟请求，必须重新输入', async () => {
  const server = createServer();
  const { env, page } = setupPage('pages/manual/index', server, { orderId: 'order-1', lineId: 'line-1' });
  await flush(80);
  server.state.phase = 'changed';
  page.barcodeChanged({ detail: '0012aB' });
  await page.submit();
  await flush(80);
  assert.ok(pending.getPendingAction().tripGuardEvidence.idempotencyChecked === true);
  assert.equal(page.data.barcode, '0012aB');
  assert.equal(page.data.pendingReleasable, true);

  const flow = page.reconfirmContext();
  await flush(15);
  const modals = modalCalls(env);
  assert.equal(modals.length, 1, '手输页直接 reconfirm 必须弹统一确认');
  assert.equal(modals[0].opts.content, pendingRelease.RELEASE_CONFIRM.content);
  await modals[0].opts.success({ confirm: true });
  await flow;
  await flush(120);
  assert.equal(pending.getPendingAction(), null);
  assert.equal(page._frozen.sessionId, 's2');
  assert.equal(page._frozen.tripId, 'trip-2');
  assert.equal(page.data.barcode, '', '不同趟/车号后旧手输内容必须清空');
  assert.equal(page._draft, null, '旧手输草稿必须清空');
  assert.equal(page.data.pendingNotice, null);
  assert.equal(page.data.context.vehicleNo, '沪B22222');

  const writesBefore = server.state.writes.length;
  await page.submit();
  await flush(40);
  assert.equal(page.data.actionErrorCode, 'VALIDATION_ERROR');
  assert.equal(server.state.writes.length, writesBefore, '旧输入清空后直接提交不得发新趟请求');
  assert.equal(server.state.writes.some((w) => /\/s2\/items$/.test(w.url)), false);

  page.barcodeChanged({ detail: '0088mM' });
  await page.submit();
  await flush(90);
  assert.equal(page.data.result.tone, 'success');
  const s2Writes = server.state.writes.filter((w) => /\/s2\/items$/.test(w.url));
  assert.equal(s2Writes.length, 1);
  assert.equal(s2Writes[0].data.barcode, '0088mM');
  assert.equal(s2Writes[0].data.entryMethod, 'manual');
  assert.equal(s2Writes[0].data.expectedTripId, 'trip-2');
  assert.equal(
    JSON.stringify(server.state.writes.filter((w) => /\/s2\//.test(w.url))).includes('0012aB'),
    false,
    '旧手输条码不得进入新趟请求',
  );
});

test('R4 选件重页 reconfirm 后旧选择隔离：旧选桶/件重/草稿清空，需重新选择；重新选择后只写新趟新 guard', async () => {
  const server = createServer();
  const { env, page } = setupPage('pages/bucket/index', server, { orderId: 'order-1', lineId: 'line-1' });
  await flush(100);
  assert.equal(page.data.error, '');
  assert.equal(page._frozen.sessionId, 's1');
  const bucket = page.data.buckets[0];
  page.selectBucket({ currentTarget: { dataset: { key: bucket.key } } });
  page.quantityChanged({ currentTarget: { dataset: { key: bucket.key } }, detail: 2 });
  assert.equal(page.data.selectedSummary.quantityText, '2 件');
  assert.equal(page.data.selectedKey, bucket.key);

  server.state.phase = 'changed';
  await page.submit();
  await flush(90);
  assert.ok(pending.getPendingAction());
  assert.equal(pending.getPendingAction().type, 'addItem');
  assert.equal(pending.getPendingAction().body.entryMethod, 'select');
  assert.equal(page.data.pendingReleasable, true);

  const flow = page.reconfirmContext();
  await flush(15);
  const modals = modalCalls(env);
  assert.equal(modals.length, 1);
  assert.equal(modals[0].opts.title, pendingRelease.RELEASE_CONFIRM.title);
  await modals[0].opts.success({ confirm: true });
  await flow;
  await flush(140);
  assert.equal(pending.getPendingAction(), null);
  assert.equal(page._frozen.sessionId, 's2');
  assert.equal(page._frozen.tripId, 'trip-2');
  assert.equal(page.data.selectedKey, '', '旧选桶必须清空');
  assert.equal(page.data.selectedBucket, null);
  assert.equal(page.data.selectedSummary, null);
  assert.equal(page._draft, null, '旧选桶草稿必须清空');
  assert.equal(page.data.buckets.every((item) => item.quantity === 1), true, '件重数量重置，不继承旧趟选择');

  const writesBefore = server.state.writes.length;
  await page.submit();
  await flush(40);
  assert.equal(page.data.actionErrorCode, 'VALIDATION_ERROR');
  assert.equal(page.data.actionError, '请先选择一种实际库存件重桶');
  assert.equal(server.state.writes.length, writesBefore, '未重新选择不得发请求');
  assert.equal(server.state.writes.some((w) => /\/s2\/items$/.test(w.url)), false);

  const nextBucket = page.data.buckets[0];
  page.selectBucket({ currentTarget: { dataset: { key: nextBucket.key } } });
  await page.submit();
  await flush(110);
  assert.equal(page.data.result.tone, 'success');
  const s2Writes = server.state.writes.filter((w) => /\/s2\/items$/.test(w.url));
  assert.equal(s2Writes.length, 1);
  assert.equal(s2Writes[0].data.entryMethod, 'select');
  assert.equal(s2Writes[0].data.pieceCount, 1);
  assert.equal(s2Writes[0].data.expectedTripId, 'trip-2');
  assert.deepEqual(s2Writes[0].data.bucket, { batchId: 'batch-2', grade: 'B', pieceWeightGrams: 25000 });
  assert.equal(JSON.stringify(server.state.writes.filter((w) => /\/s2\//.test(w.url))).includes('"pieceCount":2'), false);
});

test('R4 review.openReplace：无活动趟/旧作业次/旧 item 拒绝导航与弹窗并给可读原因；保留 pending 检查；合法项仍可进入', async () => {
  // 合法初始现场：s1 open / trip-1 active；旧 item 属于 s1。
  const server = createServer({ reviewMode: true });
  const envPage = setupPage('pages/review/index', server, { orderId: 'order-1', lineId: 'line-1' });
  const { env, page } = envPage;
  await flush(120);
  assert.equal(page.data.error, '');
  assert.equal(page._frozen.sessionId, 's1');
  assert.equal(page._activeTrip.id, 'trip-1');
  assert.equal(page.data.view.validItems.length, 1);

  // 保留 pending 检查：有 pending 时拒绝导航/弹窗并提示，不绕过。
  const pendingAction = {
    type: 'addItem',
    orderId: 'order-1',
    sessionId: 's1',
    lineId: 'line-1',
    clientKey: newUuid(),
    idempotencyKey: newUuid(),
    actorUsername: 'operator1',
    body: { lineId: 'line-1', barcode: 'PEND-01', entryMethod: 'scan', pieceCount: 1, scanFactId: null },
    createdAt: '2026-12-19T10:00:00.000Z',
  };
  pending.savePendingAction(pendingAction);
  let navBefore = navigateCalls(env).length;
  page.openReplace({ currentTarget: { dataset: { id: 'item-old' } } });
  assert.equal(navigateCalls(env).length, navBefore, 'pending 时不得导航');
  assert.equal(page.data.replaceDialog.show, false, 'pending 时不得打开换包弹窗');
  assert.equal(env.calls.filter((c) => c.kind === 'toast').pop().opts.title, workClient.PENDING_MESSAGE);
  pending.clearPendingAction();

  // 合法 item 仍可导航（item-old 为选件重项 → 跳 bucket replaceMode）。
  page.openReplace({ currentTarget: { dataset: { id: 'item-old' } } });
  let navs = navigateCalls(env);
  assert.equal(navs.length, navBefore + 1);
  assert.match(navs[navs.length - 1].opts.url, /^\/pages\/bucket\/index\?orderId=order-1&lineId=line-1&replaceItemId=item-old&sessionId=s1$/);

  // 旧 item（不属于当前冻结 session）→ 拒绝导航/弹窗并给可读原因。
  page.data.view.validItems.push({
    id: 'item-other-session',
    sessionId: 's-other',
    lineId: 'line-1',
    lineNo: 1,
    isSelect: false,
    barcodeText: 'OTHER-01',
    quantityText: '1 件',
  });
  navBefore = navigateCalls(env).length;
  page.openReplace({ currentTarget: { dataset: { id: 'item-other-session' } } });
  assert.equal(navigateCalls(env).length, navBefore, '旧 item 不得导航');
  assert.equal(page.data.replaceDialog.show, false, '旧 item 不得打开替换弹窗');
  assert.match(page.data.actionError, /旧作业次|其他作业次/);

  // 当前无活动趟：重读后 _activeTrip=null，openReplace 拒绝并提示当前没有活动趟。
  server.state.phase = 'noActive';
  await page.load(true);
  await flush(120);
  assert.equal(page._activeTrip, null);
  assert.match(page.data.contextChanged, /当前没有活动趟/);
  navBefore = navigateCalls(env).length;
  page.openReplace({ currentTarget: { dataset: { id: 'item-old' } } });
  assert.equal(navigateCalls(env).length, navBefore, '无活动趟不得导航');
  assert.equal(page.data.replaceDialog.show, false, '无活动趟不得打开替换弹窗');
  assert.match(page.data.actionError, /当前没有活动趟/);

  // 旧作业次/旧趟：冻结仍为 s1/trip-1，但当前活动趟已是 trip-2 → 拒绝导航/弹窗。
  server.state.phase = 'changed';
  await page.load(true);
  await flush(120);
  assert.equal(page._frozen.sessionId, 's1');
  assert.equal(page._activeTrip.id, 'trip-2');
  assert.match(page.data.contextChanged, /原作业趟次已变化/);
  navBefore = navigateCalls(env).length;
  page.openReplace({ currentTarget: { dataset: { id: 'item-old' } } });
  assert.equal(navigateCalls(env).length, navBefore, '旧作业次不得导航');
  assert.equal(page.data.replaceDialog.show, false, '旧作业次不得打开替换弹窗');
  assert.match(page.data.actionError, /旧作业次|旧趟/);
});

test('R4 review reconfirm 后旧换包草稿/输入清空，绑定新会话；旧 item 不再可换包，旧输入不会发往新趟', async () => {
  const server = createServer({ reviewMode: true });
  const { env, page } = setupPage('pages/review/index', server, { orderId: 'order-1', lineId: 'line-1' });
  await flush(120);
  assert.equal(page._frozen.sessionId, 's1');
  // 增加一个条码类有效项用于打开换包弹窗输入旧草稿。
  page.data.view.validItems.push({
    id: 'item-barcode-old',
    sessionId: 's1',
    lineId: 'line-1',
    lineNo: 1,
    isSelect: false,
    barcodeText: 'OLD-01',
    quantityText: '1 件',
  });
  page.openReplace({ currentTarget: { dataset: { id: 'item-barcode-old' } } });
  assert.equal(page.data.replaceDialog.show, true);
  page.replaceBarcodeChanged({ detail: 'OLD-NEW-01' });
  page.replaceReasonChanged({ detail: '旧趟草稿原因' });
  page._replaceDraft = { clientKey: 'old-draft', body: { barcode: 'OLD-NEW-01' } };
  assert.equal(page.data.replaceDialog.barcode, 'OLD-NEW-01');

  // Web 换趟；直接 reconfirm（无 pending → 不弹解除确认）→ 退出旧现场并按 activeTrip 绑定新会话 s2。
  server.state.phase = 'changed';
  const modalBefore = modalCalls(env).length;
  await page.reconfirmContext();
  await flush(140);
  assert.equal(modalCalls(env).length, modalBefore, '无 pending 的 reconfirm 不应弹解除确认');
  assert.equal(pending.getPendingAction(), null);
  assert.deepEqual(
    page._frozen && {
      sessionId: page._frozen.sessionId,
      tripId: page._frozen.tripId,
      tripVehicleNo: page._frozen.tripVehicleNo,
      tripNo: page._frozen.tripNo,
    },
    { sessionId: 's2', tripId: 'trip-2', tripVehicleNo: '沪B22222', tripNo: 3 },
  );
  assert.equal(page._activeTrip.id, 'trip-2');
  assert.equal(page._replaceDraft, null, '旧换包草稿必须清空');
  assert.deepEqual(
    {
      show: page.data.replaceDialog.show,
      itemId: page.data.replaceDialog.itemId,
      sessionId: page.data.replaceDialog.sessionId,
      lineId: page.data.replaceDialog.lineId,
      barcode: page.data.replaceDialog.barcode,
      reason: page.data.replaceDialog.reason,
      error: page.data.replaceDialog.error,
    },
    { show: false, itemId: '', sessionId: '', lineId: '', barcode: '', reason: '', error: '' },
  );
  assert.equal(page.data.view.validItems.some((item) => item.id === 'item-old' || item.id === 'item-barcode-old'), false);
  assert.equal(page.data.view.validItems.some((item) => item.id === 'item-new'), true);
  assert.equal(page.data.contextChanged, '');
  assert.equal(page.data.view.tripLabel, '第 3 趟');
  assert.equal(page.data.view.vehicleNo, '沪B22222');

  // 旧 item 已不在新作业次：openReplace 找不到/拒绝，不打开弹窗、不导航、不发请求。
  const navBefore = navigateCalls(env).length;
  const writesBefore = server.state.writes.length;
  page.openReplace({ currentTarget: { dataset: { id: 'item-barcode-old' } } });
  page.openReplace({ currentTarget: { dataset: { id: 'item-old' } } });
  assert.equal(page.data.replaceDialog.show, false);
  assert.equal(navigateCalls(env).length, navBefore);
  assert.equal(server.state.writes.length, writesBefore, '旧 item/旧草稿不得触发新趟写请求');
  assert.equal(
    server.state.writes.some((w) => String(w.url).includes('replace') || (w.data && w.data.barcode === 'OLD-NEW-01')),
    false,
  );
  assert.equal(server.state.writes.filter((w) => /\/work-sessions$/.test(w.url)).length, 1, 'reconfirm 受控 POST 当前活动趟会话一次');
});

test('R4 mine 页“解除原请求”使用同一安全校验与统一二次确认；无证据不弹窗/不解除；取消保留、确认才清', async () => {
  const server = createServer();
  const makeAction = (withEvidence) => {
    const key = newUuid();
    const action = {
      type: 'addItem',
      orderId: 'order-1',
      sessionId: 's1',
      lineId: 'line-1',
      clientKey: key,
      idempotencyKey: key,
      expectedTripId: 'trip-1',
      expectedTripVehicleNo: '沪A11111',
      actorUsername: 'operator1',
      body: { lineId: 'line-1', barcode: '0012aB', entryMethod: 'scan', pieceCount: 1, scanFactId: null, clientKey: key, expectedTripId: 'trip-1', expectedTripVehicleNo: '沪A11111' },
      createdAt: '2026-12-19T10:00:00.000Z',
    };
    if (withEvidence) {
      action.tripGuardEvidence = {
        errorCode: 'WORK_TRIP_CHANGED',
        status: 409,
        idempotencyChecked: true,
        idempotencyKey: key,
        actionType: 'addItem',
        orderId: 'order-1',
        expectedTripId: 'trip-1',
        expectedTripVehicleNo: '沪A11111',
        activeTrip: { id: 'trip-2', tripNo: 3, vehicleNo: '沪B22222', status: 'loading' },
        latestSession: { id: 's1', attemptNo: 1, status: 'closed', tripId: 'trip-1', tripNo: 2, tripVehicleNo: '沪A11111' },
        recordedAt: '2026-12-19T10:00:05.000Z',
      };
    }
    return action;
  };

  // 无证据（仅 timeout 等 unknown）：不显示解除；直接调用也不弹确认、不清理、不发请求。
  let action = makeAction(false);
  let setup = setupPage('pages/mine/index', server, {}, { storage: { [STORAGE_KEYS.pendingAction]: action } });
  let { env, page } = setup;
  page.refreshPending();
  assert.equal(page.data.pendingReleasable, false);
  const modalBefore = modalCalls(env).length;
  await page.refreshPending();
  await page.releasePending();
  await flush(30);
  assert.equal(modalCalls(env).length, modalBefore, '无证据不得弹解除确认');
  assert.equal(pending.getPendingAction().idempotencyKey, action.idempotencyKey);
  assert.equal(server.state.requests.length, 0);
  pending.clearPendingAction();

  // 有 409 证据：取消统一确认保留；再次确认才清除。
  action = makeAction(true);
  setup = setupPage('pages/mine/index', server, {}, { storage: { [STORAGE_KEYS.pendingAction]: action } });
  env = setup.env;
  page = setup.page;
  page.refreshPending();
  assert.equal(page.data.pendingReleasable, true);
  const heldJson = JSON.stringify(pending.getPendingAction());
  const cancelFlow = page.releasePending();
  await flush(10);
  let modals = modalCalls(env);
  assert.equal(modals.length, 1);
  assert.equal(modals[0].opts.title, pendingRelease.RELEASE_CONFIRM.title);
  assert.equal(modals[0].opts.content, pendingRelease.RELEASE_CONFIRM.content);
  await modals[0].opts.success({ confirm: false });
  await cancelFlow;
  assert.equal(JSON.stringify(pending.getPendingAction()), heldJson, '取消保留原待确认记录');
  assert.equal(server.state.requests.length, 0);
  const confirmFlow = page.releasePending();
  await flush(10);
  modals = modalCalls(env);
  assert.equal(modals.length, 2);
  await modals[1].opts.success({ confirm: true });
  await confirmFlow;
  await flush(30);
  assert.equal(pending.getPendingAction(), null);
  assert.equal(page.data.pendingReleasable, false);
  assert.equal(page.data.pendingNotice, null);
  assert.equal(server.state.requests.length, 0, '解除仅基于已持久证据与安全校验，不靠 GET 快照推断');
});
