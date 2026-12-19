const { test, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const { installWx, requests } = require('./helpers.cjs');
const { STORAGE_KEYS } = require('../utils/constants');
const pending = require('../utils/pending-action');
const pendingRelease = require('../utils/pending-release');
const { newUuid } = require('../utils/uuid');
const {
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

function pendingCreateAction(key, overrides = {}) {
  return Object.assign(
    {
      type: 'createSession',
      orderId: 'order-1',
      sessionId: null,
      body: { expectedTripId: 'trip-1', expectedTripVehicleNo: '沪A11111' },
      expectedTripId: 'trip-1',
      expectedTripVehicleNo: '沪A11111',
      idempotencyKey: key,
      actorUsername: 'operator1',
      createdAt: '2026-12-19T10:00:00.000Z',
    },
    overrides,
  );
}

test('R4 扫码页直接 reconfirm：先核对原请求，仍待确认且有 409 证据才弹统一二次确认；取消保留全部现场，确认后清待确认并绑定当前活动趟，旧条码已清且不能再提交新趟', async () => {
  const server = createServer();
  const { env, page } = setupPage('pages/scan/index', server, { orderId: 'order-1', lineId: 'line-1' });
  await flush(80);
  assert.equal(page.data.error, '');
  assert.equal(page._frozen.sessionId, 's1');

  // Web 换车/换趟：旧会话 s1 关闭，新活动趟 t2（尚无会话）。
  server.state.phase = 'changed';
  page.setData({ barcode: '0012aB' });
  await page.submit();
  await flush(80);
  let held = pending.getPendingAction();
  assert.ok(held);
  assert.equal(held.type, 'addItem');
  assert.equal(held.tripGuardEvidence.idempotencyChecked, true);
  assert.equal(page.data.pendingReleasable, true);
  assert.match(page.data.contextChanged, /原作业趟次已变化/);
  const heldJson = JSON.stringify(held);

  // 直接点“重新读取并按当前现场确认”：先核对（GET 原会话 + 同键重放原 POST 得到带证据 409），再弹统一确认。
  const reconfirmCancel = page.reconfirmContext();
  await flush(15);
  let modals = modalCalls(env);
  assert.equal(modals.length, 1, '直接 reconfirm 必须经过同一个二次确认，不得自动解除');
  assert.equal(modals[0].opts.title, pendingRelease.RELEASE_CONFIRM.title);
  assert.equal(modals[0].opts.content, pendingRelease.RELEASE_CONFIRM.content);
  assert.equal(modals[0].opts.confirmText, pendingRelease.RELEASE_CONFIRM.confirmText);
  assert.equal(modals[0].opts.cancelText, pendingRelease.RELEASE_CONFIRM.cancelText);
  const modalRequests = server.state.requests.length;
  await modals[0].opts.success({ confirm: false });
  await reconfirmCancel;
  await flush(25);
  assert.equal(JSON.stringify(pending.getPendingAction()), heldJson, '取消不得改变 pending/原 key/正文/证据');
  assert.equal(page._frozen.sessionId, 's1', '取消不得改变原冻结现场');
  assert.equal(page._frozen.tripId, 'trip-1');
  assert.equal(page.data.barcode, '0012aB', '取消不得清空输入');
  assert.equal(page.data.pendingReleasable, true);
  assert.equal(page.data.unknown, true);
  assert.equal(page.data.actionErrorCode, 'PENDING_RELEASE_CANCELLED');
  assert.equal(server.state.requests.length, modalRequests, '取消确认后不得再发写请求/绑定新趟');
  assert.equal(server.state.requests.some((r) => /\/s2\//.test(r.url)), false);

  // 再次确认现场并明确同意解除；确认后才解除并按 context.activeTrip 绑定当前活动趟。
  const reconfirmConfirm = page.reconfirmContext();
  await flush(15);
  modals = modalCalls(env);
  assert.equal(modals.length, 2);
  await modals[1].opts.success({ confirm: true });
  await reconfirmConfirm;
  await flush(120);
  assert.equal(pending.getPendingAction(), null, '确认解除后 pending 清空');
  assert.deepEqual(
    page._frozen && {
      sessionId: page._frozen.sessionId,
      tripId: page._frozen.tripId,
      tripVehicleNo: page._frozen.tripVehicleNo,
      tripNo: page._frozen.tripNo,
    },
    { sessionId: 's2', tripId: 'trip-2', tripVehicleNo: '沪B22222', tripNo: 3 },
  );
  assert.equal(page.data.pendingNotice, null);
  assert.equal(page.data.pendingReleasable, false);
  assert.equal(page.data.context.tripLabel, '第 3 趟');
  assert.equal(page.data.context.vehicleNo, '沪B22222');
  assert.equal(page.data.barcode, '', '切到不同趟/车号后旧条码必须清空');
  assert.equal(page._draft, null, '旧草稿必须清空');
  assert.equal(page._frozen.tripId === 'trip-1', false);

  // 无待确认提示干扰下直接点击旧提交：旧码已清，校验失败，不向新趟发任何请求。
  const writesBeforeOldClick = server.state.writes.length;
  const s2ItemWritesBefore = server.state.writes.filter((w) => /\/s2\/items$/.test(w.url)).length;
  assert.equal(s2ItemWritesBefore, 0);
  await page.submit();
  await flush(40);
  assert.equal(page.data.actionErrorCode, 'VALIDATION_ERROR');
  assert.match(page.data.actionError, /请扫描或输入完整条码/);
  assert.equal(server.state.writes.length, writesBeforeOldClick, '旧条码/空输入不得发出新趟写请求');
  assert.equal(server.state.writes.some((w) => /\/s2\/items$/.test(w.url)), false);
  assert.equal(server.state.writes.some((w) => w.data && w.data.barcode === '0012aB' && /\/s2\//.test(w.url)), false);

  // 重新扫码（新条码）后只写新 session s2 与新 guard。
  page.setData({ barcode: '0099zZ' });
  await page.submit();
  await flush(90);
  assert.equal(page.data.actionError, '');
  assert.equal(page.data.result.tone, 'success');
  assert.equal(page.data.result.title, '服务端已收到登记');
  const s2Writes = server.state.writes.filter((w) => /\/s2\/items$/.test(w.url));
  assert.equal(s2Writes.length, 1);
  assert.equal(s2Writes[0].data.barcode, '0099zZ');
  assert.equal(s2Writes[0].data.expectedTripId, 'trip-2');
  assert.equal(s2Writes[0].data.expectedTripVehicleNo, '沪B22222');
  const s1ItemWrites = server.state.writes.filter((w) => /\/s1\/items$/.test(w.url));
  assert.equal(s1ItemWrites.length, 3, '首次写 + 取消/确认两次核对均只对旧 s1 同键重放原请求');
  s1ItemWrites.forEach((write) => {
    assert.equal(write.header['Idempotency-Key'], JSON.parse(heldJson).idempotencyKey);
    assert.equal(write.data.barcode, '0012aB');
    assert.equal(write.data.expectedTripId, 'trip-1');
  });
});

test('R4 仅超时/断网/500 无 409 证据：页面不显示解除、直接 reconfirm/显式解除均不弹确认、不清 pending、不改原冻结与输入', async () => {
  const scenarios = [
    { mode: 'timeout', code: 'TIMEOUT' },
    { mode: 'network', code: 'NETWORK_ERROR' },
    { mode: '500', code: 'INTERNAL_ERROR' },
  ];
  for (const scenario of scenarios) {
    pending.clearPendingAction();
    const server = createServer();
    const { env, page } = setupPage('pages/scan/index', server, { orderId: 'order-1', lineId: 'line-1' });
    await flush(80);
    assert.equal(page._frozen.sessionId, 's1');
    server.state.phase = 'changed';
    server.state.itemWriteMode = scenario.mode;
    page.setData({ barcode: '0012aB' });
    await page.submit();
    await flush(80);
    const held = pending.getPendingAction();
    assert.ok(held, scenario.mode);
    assert.equal(held.tripGuardEvidence, undefined, scenario.mode);
    assert.equal(page.data.pendingReleasable, false, `${scenario.mode}: 不得生成解除按钮`);
    assert.equal(page.data.actionErrorCode, scenario.code, scenario.mode);
    assert.equal(page.data.unknown, true, scenario.mode);
    const heldJson = JSON.stringify(held);
    const requestBefore = server.state.requests.length;
    const modalBefore = modalCalls(env).length;

    // 直接 reconfirm：先核对原请求（GET 原会话 + 同键重放，仍超时/断网/500）→ 结果未知，不弹确认、不清理。
    await page.reconfirmContext();
    await flush(80);
    assert.equal(modalCalls(env).length, modalBefore, `${scenario.mode}: 无证据不得弹解除确认`);
    assert.equal(JSON.stringify(pending.getPendingAction()), heldJson, `${scenario.mode}: pending 原样保留`);
    assert.equal(page._frozen.sessionId, 's1', `${scenario.mode}: 原冻结保留`);
    assert.equal(page._frozen.tripId, 'trip-1');
    assert.equal(page.data.barcode, '0012aB', `${scenario.mode}: 输入保留`);
    assert.equal(page.data.pendingReleasable, false, scenario.mode);
    assert.match(page.data.actionError, /未确认|超时|网络|服务|保留/, scenario.mode);
    assert.equal(page.data.actionErrorCode, 'PENDING_RELEASE_BLOCKED', scenario.mode);
    assert.equal(server.state.requests.length, requestBefore + 2, `${scenario.mode}: 仅核对 GET+同键重放，无推断 GET/绑定`);

    // 显式解除入口：无证据直接安全拒绝，不弹窗、不发请求、不清 pending。
    const beforeReleaseModal = modalCalls(env).length;
    const beforeReleaseReq = server.state.requests.length;
    await page.releasePending();
    await flush(30);
    assert.equal(modalCalls(env).length, beforeReleaseModal, `${scenario.mode}: 显式解除无证据不弹确认`);
    assert.equal(server.state.requests.length, beforeReleaseReq, `${scenario.mode}: 显式解除不读快照不推断`);
    assert.equal(JSON.stringify(pending.getPendingAction()), heldJson, `${scenario.mode}: pending 保留`);
    assert.equal(page.data.actionErrorCode, 'TRIP_CHANGE_RELEASE_UNSAFE', scenario.mode);
    assert.equal(page.data.pendingReleasable, false, scenario.mode);
    assert.equal(page._frozen.sessionId, 's1');
    assert.equal(page.data.barcode, '0012aB');
    // 之后原账号仍可继续显式重试原请求（同 key 原正文）。
    assert.equal(server.state.requests.some((r) => r.method === 'POST' && r.header['Idempotency-Key'] === held.idempotencyKey), true);
  }
});

test('R4 创建作业次回执恢复（页面）：verify 同键原正文重放命中 → 清 pending、呈现“原创建请求已执行（回执恢复）”、刷新最新活动趟状态', async () => {
  const key = newUuid();
  const action = pendingCreateAction(key);
  const server = createServer({
    phase: 'readyActiveTrip',
    originalCreateKey: key,
    createSessionMode: 'replay-original',
  });
  const { env, page } = setupPage(
    'pages/scan/index',
    server,
    { orderId: 'order-1', lineId: 'line-1' },
    { storage: { [STORAGE_KEYS.pendingAction]: action } },
  );
  await flush(100);
  assert.equal(page.data.error, '');
  assert.equal(page._frozen.sessionId, 's2', '入页仍用当前活动趟已有会话，不自动重放原创建请求');
  assert.ok(pending.getPendingAction(), '入页未清除原创建待确认记录');
  assert.equal(page.data.pendingReleasable, false, '无证据不显示解除');
  assert.equal(server.state.requests.filter((r) => r.method === 'POST').length, 0, '入页只读，未发创建请求');

  await page.verifyPending();
  await flush(140);
  assert.equal(pending.getPendingAction(), null, '命中服务端原记录后清 pending');
  assert.ok(page.data.result, '应展示回执恢复结果');
  assert.equal(page.data.result.title, '原创建请求已执行（回执恢复）');
  assert.equal(page.data.result.tone, 'success');
  assert.equal(page.data.unknown, false);
  assert.equal(page.data.pendingNotice, null);
  assert.equal(page.data.pendingReleasable, false);
  assert.equal(page.data.actionError, '');
  assert.equal(page._frozen.sessionId, 's2', '刷新后仍绑定当前活动趟的 s2');
  assert.equal(page._frozen.tripId, 'trip-2');
  assert.equal(page._frozen.tripVehicleNo, '沪B22222');
  assert.equal(page._frozen.tripNo, 3);
  assert.equal(page.data.context.tripLabel, '第 3 趟');
  assert.equal(page.data.context.vehicleNo, '沪B22222');

  const posts = server.state.requests.filter((r) => r.method === 'POST' && /\/work-sessions$/.test(r.url));
  assert.equal(posts.length, 1, 'verify 只用原 key 重放一次 POST work-sessions');
  assert.equal(posts[0].header['Idempotency-Key'], key);
  assert.deepEqual(posts[0].data, { expectedTripId: 'trip-1', expectedTripVehicleNo: '沪A11111' });
  const workLists = server.state.requests.filter((r) => r.method === 'GET' && /\/work-list/.test(r.url));
  assert.ok(workLists.length >= 2, '原结果之后须再读最新 work-list 以刷新当前状态');
  const postKeys = server.state.requests
    .filter((r) => r.method === 'POST' && /\/work-sessions$/.test(r.url))
    .map((r) => r.header['Idempotency-Key']);
  assert.equal(postKeys.every((value) => value === key), true, '不得新造 key');
});

test('R4 创建作业次 409 证据恢复（页面）：直接 reconfirm 再同键重放得证据→统一确认（取消全保留/确认才解除）→按当前 activeTrip 新建并冻结 s2→可继续提交', async () => {
  const key = newUuid();
  const action = pendingCreateAction(key);
  const server = createServer({ phase: 'readyActiveTrip' });
  const { env, page } = setupPage(
    'pages/scan/index',
    server,
    { orderId: 'order-1', lineId: 'line-1' },
    { storage: { [STORAGE_KEYS.pendingAction]: action } },
  );
  await flush(100);
  assert.equal(page._frozen.sessionId, 's2');
  assert.ok(pending.getPendingAction());
  assert.equal(server.state.requests.filter((r) => r.method === 'POST').length, 0);

  // Web 已换趟：服务端当前为旧 s1 closed + activeTrip t2；原 create 请求无幂等记录 → 带证据 409。
  server.state.phase = 'changed';
  server.state.createSessionMode = 'evidence';
  server.state.originalCreateKey = key;

  // 仅点“核对清单结果”：同键重放得到证据并写 pending，返回待确认，不弹窗、不自动解除。
  await page.verifyPending();
  await flush(120);
  let held = pending.getPendingAction();
  assert.ok(held);
  assert.equal(held.idempotencyKey, key);
  assert.equal(held.tripGuardEvidence.errorCode, 'WORK_TRIP_CHANGED');
  assert.equal(held.tripGuardEvidence.actionType, 'createSession');
  assert.equal(held.tripGuardEvidence.idempotencyChecked, true);
  assert.equal(typeof held.tripGuardEvidence.recordedAt, 'string');
  assert.equal(page.data.pendingReleasable, true);
  assert.equal(page.data.result.title, '服务端已确认原请求未执行');
  assert.equal(page.data.unknown, true);
  assert.equal(modalCalls(env).length, 0, '仅核对不得自动弹确认/解除');
  assert.equal(page._frozen.sessionId, 's2', '核对未清 pending 前不改原冻结现场');

  // 直接 reconfirm → 再核对（同 key 原正文，仍 409 证据）→ 统一二次确认 → 先取消：pending/原冻结保留。
  const pendingBeforeCancel = JSON.stringify(pending.getPendingAction());
  const cancelFlow = page.reconfirmContext();
  await flush(20);
  let modals = modalCalls(env);
  assert.equal(modals.length, 1);
  assert.equal(modals[0].opts.title, pendingRelease.RELEASE_CONFIRM.title);
  assert.equal(modals[0].opts.content, pendingRelease.RELEASE_CONFIRM.content);
  await modals[0].opts.success({ confirm: false });
  await cancelFlow;
  await flush(30);
  assert.equal(JSON.stringify(pending.getPendingAction()), pendingBeforeCancel, '取消保留 pending 与证据');
  assert.equal(page._frozen.sessionId, 's2');
  assert.equal(page.data.pendingReleasable, true);
  assert.equal(page.data.actionErrorCode, 'PENDING_RELEASE_CANCELLED');
  assert.equal(
    server.state.requests.filter((r) => r.method === 'POST' && /\/work-sessions$/.test(r.url)).every(
      (r) => r.header['Idempotency-Key'] === key,
    ),
    true,
    '取消前只有原 key 重放，没有新 key/新趟写',
  );

  // 再次 reconfirm → 统一确认 → 确认后才解除；随后按 context.activeTrip 受控 POST 建/取当前活动趟会话并冻结新 s2。
  const confirmFlow = page.reconfirmContext();
  await flush(20);
  modals = modalCalls(env);
  assert.equal(modals.length, 2);
  await modals[1].opts.success({ confirm: true });
  await confirmFlow;
  await flush(140);
  assert.equal(pending.getPendingAction(), null, '确认后才真正解除');
  assert.deepEqual(
    page._frozen && {
      sessionId: page._frozen.sessionId,
      tripId: page._frozen.tripId,
      tripVehicleNo: page._frozen.tripVehicleNo,
      tripNo: page._frozen.tripNo,
    },
    { sessionId: 's2', tripId: 'trip-2', tripVehicleNo: '沪B22222', tripNo: 3 },
  );
  assert.equal(page.data.context.tripLabel, '第 3 趟');
  assert.equal(page.data.context.vehicleNo, '沪B22222');
  assert.equal(page.data.pendingNotice, null);
  assert.equal(page.data.pendingReleasable, false);

  const sessionPosts = server.state.requests.filter((r) => r.method === 'POST' && /\/work-sessions$/.test(r.url));
  const replayPosts = sessionPosts.filter((r) => r.header['Idempotency-Key'] === key);
  const freshPosts = sessionPosts.filter((r) => r.header['Idempotency-Key'] !== key);
  assert.ok(replayPosts.length >= 2, '核对/直接 reconfirm 均使用原 key+原正文同键重放');
  replayPosts.forEach((r) => {
    assert.deepEqual(r.data, { expectedTripId: 'trip-1', expectedTripVehicleNo: '沪A11111' });
  });
  assert.equal(freshPosts.length, 1, '解除后仅为当前活动趟受控 POST 一次新会话');
  assert.deepEqual(freshPosts[0].data, { expectedTripId: 'trip-2', expectedTripVehicleNo: '沪B22222' });
  assert.equal(server.state.writes.filter((w) => /\/work-sessions$/.test(w.url)).length, 1);
  assert.equal(server.state.writes.some((w) => /\/s1\//.test(w.url)), false, '旧创建请求不得改挂/重放到旧趟');

  // 原账号解除后可在当前新趟继续提交（新 key、新 guard、只写 s2）。
  page.setData({ barcode: '0077qQ' });
  await page.submit();
  await flush(100);
  assert.equal(page.data.result.tone, 'success');
  assert.equal(page.data.result.title, '服务端已收到登记');
  const itemWrites = server.state.writes.filter((w) => /\/items$/.test(w.url));
  assert.equal(itemWrites.length, 1);
  assert.match(itemWrites[0].url, /\/work-sessions\/s2\/items$/);
  assert.equal(itemWrites[0].data.barcode, '0077qQ');
  assert.equal(itemWrites[0].data.expectedTripId, 'trip-2');
  assert.notEqual(itemWrites[0].header['Idempotency-Key'], key);
});

test('R4 创建作业次超时后重新进入页面：同键重放命中→回执恢复并受控绑定当前活动趟；未命中带证据→入页仅提示、不自动解除', async () => {
  // 1) 命中服务端原记录：重放原 key+原正文返回原结果（原趟旧快照）→ 入页呈现回执恢复；pending 已清后为当前活动趟新建 s2。
  const keyHit = newUuid();
  const hitAction = pendingCreateAction(keyHit);
  let server = createServer({
    phase: 'changed',
    originalCreateKey: keyHit,
    createSessionMode: 'replay-original',
  });
  let setup = setupPage(
    'pages/scan/index',
    server,
    { orderId: 'order-1', lineId: 'line-1' },
    { storage: { [STORAGE_KEYS.pendingAction]: hitAction } },
  );
  await flush(160);
  let { env, page } = setup;
  assert.equal(page.data.error, '');
  assert.equal(pending.getPendingAction(), null, '同键重放命中后清 pending');
  assert.ok(page.data.result, '入页也呈现回执恢复，而非静默处理');
  assert.equal(page.data.result.title, '原创建请求已执行（回执恢复）');
  assert.equal(page.data.result.tone, 'success');
  assert.equal(page.data.pendingNotice, null);
  assert.equal(page._frozen.sessionId, 's2');
  assert.equal(page._frozen.tripId, 'trip-2');
  assert.equal(page._frozen.tripVehicleNo, '沪B22222');
  assert.equal(page.data.context.tripLabel, '第 3 趟');
  assert.equal(page.data.context.vehicleNo, '沪B22222');
  let posts = server.state.requests.filter((r) => r.method === 'POST' && /\/work-sessions$/.test(r.url));
  assert.equal(posts.length, 2, '先同键重放原创建请求，再为当前活动趟受控建新会话');
  assert.equal(posts[0].header['Idempotency-Key'], keyHit);
  assert.deepEqual(posts[0].data, { expectedTripId: 'trip-1', expectedTripVehicleNo: '沪A11111' });
  assert.notEqual(posts[1].header['Idempotency-Key'], keyHit);
  assert.deepEqual(posts[1].data, { expectedTripId: 'trip-2', expectedTripVehicleNo: '沪B22222' });
  assert.equal(posts.filter((r) => r.header['Idempotency-Key'] === keyHit).length, 1, '成功命中原记录后不再重放旧 key');
  assert.equal(server.state.writes.some((w) => /\/s1\//.test(w.url)), false, '原创建回执不得改挂/写入旧趟作业项');

  // 2) 未命中且 409 带证据：入页只提示并保存证据，不自动解除、不建新趟；由原账号后续统一确认解除。
  const keyEvidence = newUuid();
  const evidenceAction = pendingCreateAction(keyEvidence);
  server = createServer({
    phase: 'changed',
    originalCreateKey: keyEvidence,
    createSessionMode: 'evidence',
  });
  setup = setupPage(
    'pages/scan/index',
    server,
    { orderId: 'order-1', lineId: 'line-1' },
    { storage: { [STORAGE_KEYS.pendingAction]: evidenceAction } },
  );
  await flush(160);
  env = setup.env;
  page = setup.page;
  assert.equal(page.data.error, '');
  const held = pending.getPendingAction();
  assert.ok(held, '入页不得自动清除待确认记录');
  assert.equal(held.idempotencyKey, keyEvidence);
  assert.equal(held.tripGuardEvidence.errorCode, 'WORK_TRIP_CHANGED');
  assert.equal(held.tripGuardEvidence.idempotencyChecked, true);
  assert.equal(held.tripGuardEvidence.actionType, 'createSession');
  assert.equal(page.data.pendingNotice !== null, true);
  assert.equal(page.data.pendingReleasable, true, '证据已持久化，原账号可显式确认解除');
  assert.equal(page._frozen || null, null, '未解除前不得冻结旧趟或新趟');
  assert.equal(page.data.context.tripLabel, '第 3 趟', '页面读取到的服务端当前现场仍展示');
  posts = server.state.requests.filter((r) => r.method === 'POST');
  assert.equal(posts.length, 1, '仅同键重放一次原创建请求，未自动建新趟');
  assert.equal(posts[0].header['Idempotency-Key'], keyEvidence);
  assert.deepEqual(posts[0].data, { expectedTripId: 'trip-1', expectedTripVehicleNo: '沪A11111' });
  assert.equal(modalCalls(env).length, 0, '入页不自动弹确认或解除');
  assert.equal(server.state.writes.filter((w) => /\/work-sessions$/.test(w.url)).length, 0, '入页未创建任何新作业次');
});
