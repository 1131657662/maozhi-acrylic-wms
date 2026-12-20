const { test, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const pending = require('../utils/pending-action');
const pendingRelease = require('../utils/pending-release');
const { createServer, flush, setupPage, modalCalls } = require('./r4-harness.cjs');

afterEach(() => {
  pending.clearPendingAction();
  delete global.wx;
  delete global.Page;
});

function selectFirstBucket(page, quantity) {
  const bucket = page.data.buckets[0];
  page.selectBucket({ currentTarget: { dataset: { key: bucket.key } } });
  if (quantity && quantity > 1) {
    page.quantityChanged({ currentTarget: { dataset: { key: bucket.key } }, detail: quantity });
  }
  return bucket;
}

test('R4 bucket replaceMode 无活动趟：不 POST sessions、不冻结旧趟、禁提交；reconfirm 仍无活动趟且退出旧换包引用', async () => {
  const server = createServer({ phase: 'noActive', reviewMode: true });
  const { env, page } = setupPage('pages/bucket/index', server, {
    orderId: 'order-1',
    lineId: 'line-1',
    replaceItemId: 'item-old',
    sessionId: 's1',
  });
  await flush(140);
  assert.equal(page.data.error, '');
  assert.equal(page.data.replaceMode, true);
  assert.equal(page._frozen || null, null, '无活动趟不得冻结旧趟');
  assert.match(page.data.contextChanged, /当前没有活动趟/);
  assert.equal(page.data.latestSite.tripLabel, '当前没有活动趟');
  assert.equal(page.data.latestSite.vehicleNo, '车号待确认');
  assert.equal(server.state.requests.filter((r) => r.method !== 'GET').length, 0, '入页只读，不得 POST sessions/写');

  // 即使页面仍显示候选且用户点选，也不得提交（不 POST、不写）。
  selectFirstBucket(page, 2);
  assert.ok(page.data.selectedSummary);
  await page.submit();
  await flush(50);
  assert.equal(page.data.actionErrorCode, 'WORK_CONTEXT_MISSING');
  assert.match(page.data.actionError, /当前没有活动趟|活动趟作业身份/);
  assert.equal(page.data.result, null);
  assert.equal(server.state.writes.length, 0, '无活动趟禁提交，不得写入');
  assert.equal(server.state.requests.filter((r) => r.method === 'POST' && /\/work-sessions$/.test(r.url)).length, 0);

  // 直接 reconfirm：无 pending 不弹确认；仍无活动趟 → 不 POST sessions、不冻结旧趟；退出旧换包引用并清选择。
  const modalBefore = modalCalls(env).length;
  await page.reconfirmContext();
  await flush(140);
  assert.equal(modalCalls(env).length, modalBefore, '无 pending 不应弹解除确认');
  assert.equal(pending.getPendingAction(), null);
  assert.equal(page._frozen || null, null, 'reconfirm 后仍不得冻结旧趟');
  assert.equal(page.data.replaceMode, false, '退出旧换包模式');
  assert.equal(page.data.replaceItemId, '');
  assert.equal(page.data.replaceSessionId, '');
  assert.equal(page.data.selectedKey, '');
  assert.equal(page.data.selectedBucket, null);
  assert.equal(page.data.selectedSummary, null);
  assert.equal(page._draft, null);
  assert.match(page.data.contextChanged, /当前没有活动趟/);
  assert.equal(page.data.context.tripLabel, '当前没有活动趟');
  assert.equal(page.data.context.vehicleNo, '车号待确认', '不得沿用旧车号');
  assert.equal(server.state.requests.filter((r) => r.method === 'POST' && /\/work-sessions$/.test(r.url)).length, 0, '无活动趟不得 POST sessions');
  assert.equal(server.state.writes.length, 0);

  const writesBefore = server.state.writes.length;
  await page.plusBucket({ currentTarget: { dataset: { key: page.data.buckets[0].key } } });
  await flush(40);
  assert.equal(page.data.actionErrorCode, 'WORK_CONTEXT_MISSING');
  assert.equal(server.state.writes.length, writesBefore, '无活动趟仍禁止提交');
});

test('R4 bucket replaceMode 旧作业次：活动趟已换新 t2 且旧会话 closed → 不把旧换包挂新趟；reconfirm 退出旧换包并绑定当前活动趟，旧 replaceItemId/sessionId/选择不遗留', async () => {
  const server = createServer({ phase: 'changed', reviewMode: true });
  const { env, page } = setupPage('pages/bucket/index', server, {
    orderId: 'order-1',
    lineId: 'line-1',
    replaceItemId: 'item-old',
    sessionId: 's1',
  });
  await flush(140);
  assert.equal(page.data.error, '');
  assert.equal(page._frozen || null, null, '旧换包的旧会话/旧趟不可复用，不得冻结到新趟');
  assert.equal(page.data.replaceMode, true);
  assert.match(page.data.contextChanged, /原换包作业次已关闭或失效|原作业趟次已变化/);
  assert.match(page.data.contextChanged, /重新确认/);
  assert.equal(page.data.latestSite.tripLabel, '第 3 趟');
  assert.equal(page.data.latestSite.vehicleNo, '沪B22222');

  // 未重新确认前不得把旧换包提交到新趟，也不得向旧/新会话发写请求。
  selectFirstBucket(page);
  await page.submit();
  await flush(50);
  assert.equal(page.data.actionErrorCode, 'WORK_CONTEXT_MISSING');
  assert.equal(server.state.writes.length, 0);
  assert.equal(server.state.requests.filter((r) => r.method === 'POST').length, 0);

  // reconfirm（无 pending → 无解除确认）：退出旧换包、清旧引用/选择，按 activeTrip 受控 POST 新会话并冻结。
  const modalBefore = modalCalls(env).length;
  await page.reconfirmContext();
  await flush(160);
  assert.equal(modalCalls(env).length, modalBefore);
  assert.equal(pending.getPendingAction(), null);
  assert.equal(page.data.replaceMode, false, '退出旧换包模式');
  assert.equal(page.data.replaceItemId, '');
  assert.equal(page.data.replaceSessionId, '');
  assert.equal(page.data.selectedKey, '');
  assert.equal(page.data.selectedBucket, null);
  assert.equal(page.data.selectedSummary, null);
  assert.equal(page._draft, null);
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
  const posts = server.state.writes.filter((w) => w.method === 'POST');
  assert.equal(posts.length, 1);
  assert.match(posts[0].url, /\/outbound\/order-1\/work-sessions$/);
  assert.deepEqual(posts[0].data, { expectedTripId: 'trip-2', expectedTripVehicleNo: '沪B22222' });
  assert.equal(server.state.writes.some((w) => /replace/.test(w.url) || /item-old/.test(w.url)), false);
  assert.equal(server.state.requests.some((r) => /replace/.test(r.url)), false, '未重新确认前不得重放/发送旧 replace');

  // 之后只能作为当前新趟的普通新增（不是 replace），不带旧 replaceItemId/sessionId/选择。
  selectFirstBucket(page, 1);
  await page.plusBucket({ currentTarget: { dataset: { key: page.data.buckets[0].key } } });
  await flush(120);
  assert.equal(page.data.actionError, '');
  assert.equal(page.data.result.tone, 'success');
  const s2Writes = server.state.writes.filter((w) => /\/s2\/items$/.test(w.url));
  assert.equal(s2Writes.length, 1);
  assert.equal(s2Writes[0].data.entryMethod, 'select');
  assert.equal(s2Writes[0].data.expectedTripId, 'trip-2');
  assert.equal(s2Writes[0].data.expectedTripVehicleNo, '沪B22222');
  assert.equal(server.state.writes.some((w) => /replace/.test(w.url) || /item-old/.test(w.url)), false);
  assert.equal(server.state.writes.filter((w) => /\/work-sessions\/s2\/items$/.test(w.url)).length, 1);
});

test('R4 bucket replaceMode 409→直接 reconfirm：同键重放原 replace 取证据→统一确认（取消保留 pending/旧换包/选择；确认才解除）→退出旧换包并绑定新趟→只新增到新趟', async () => {
  const server = createServer({ phase: 'initial', reviewMode: true });
  const { env, page } = setupPage('pages/bucket/index', server, {
    orderId: 'order-1',
    lineId: 'line-1',
    replaceItemId: 'item-old',
    sessionId: 's1',
  });
  await flush(140);
  assert.equal(page.data.error, '');
  assert.equal(page.data.replaceMode, true);
  assert.equal(page._frozen.sessionId, 's1', '旧换包仍是当前活动趟 open 会话时可继续换包');
  assert.equal(page._frozen.tripId, 'trip-1');
  assert.equal(page.data.contextChanged, '');
  assert.equal(server.state.writes.length, 0);

  // 选择实际桶并改件重（稍后验证取消时保留、确认后清空）。
  selectFirstBucket(page, 2);
  const selectedKeyBefore = page.data.selectedKey;
  assert.ok(selectedKeyBefore);
  assert.equal(page.data.selectedSummary.quantityText, '2 件');

  // Web 换趟/换车：提交旧换包 → 409 WORK_TRIP_CHANGED + idempotencyChecked:true（原 replace 未执行）。
  server.state.phase = 'changed';
  await page.submit();
  await flush(110);
  const held = pending.getPendingAction();
  assert.ok(held);
  assert.equal(held.type, 'replace');
  assert.equal(held.sessionId, 's1');
  assert.equal(held.itemId, 'item-old');
  assert.equal(held.tripGuardEvidence.idempotencyChecked, true);
  assert.equal(held.tripGuardEvidence.actionType, 'replace');
  assert.equal(page.data.pendingReleasable, true);
  assert.match(page.data.contextChanged, /原作业趟次已变化/);
  assert.equal(page.data.latestSite.tripLabel, '第 3 趟');
  assert.equal(page.data.replaceMode, true);
  assert.equal(page.data.replaceItemId, 'item-old');
  assert.equal(page.data.replaceSessionId, 's1');
  assert.equal(page._frozen.sessionId, 's1');
  const heldJson = JSON.stringify(held);
  const selectedKeyHeld = page.data.selectedKey;
  assert.equal(selectedKeyHeld, selectedKeyBefore);

  // 直接 reconfirm：先同 s1 清单核对 + 同 key/原正文重放原 replace → 仍 409 证据 → 统一确认。
  const cancelFlow = page.reconfirmContext();
  await flush(20);
  let modals = modalCalls(env);
  assert.equal(modals.length, 1, '直接 reconfirm 必须弹统一确认，不得自动解除');
  assert.equal(modals[0].opts.title, pendingRelease.RELEASE_CONFIRM.title);
  assert.equal(modals[0].opts.content, pendingRelease.RELEASE_CONFIRM.content);
  const requestsBeforeCancel = server.state.requests.length;
  await modals[0].opts.success({ confirm: false });
  await cancelFlow;
  await flush(30);
  assert.equal(JSON.stringify(pending.getPendingAction()), heldJson, '取消不得改变 pending/证据');
  assert.equal(page._frozen.sessionId, 's1', '取消保留原冻结旧趟');
  assert.equal(page._frozen.tripId, 'trip-1');
  assert.equal(page.data.replaceMode, true, '取消不解散旧换包现场');
  assert.equal(page.data.replaceItemId, 'item-old');
  assert.equal(page.data.replaceSessionId, 's1');
  assert.equal(page.data.selectedKey, selectedKeyHeld, '取消保留当前选择');
  assert.equal(page.data.selectedSummary.quantityText, '2 件');
  assert.ok(page._draft, '取消保留当前草稿');
  assert.equal(page.data.actionErrorCode, 'PENDING_RELEASE_CANCELLED');
  assert.equal(server.state.requests.length, requestsBeforeCancel, '取消后不得继续绑定新趟或写请求');
  assert.equal(server.state.writes.filter((w) => /\/s2\//.test(w.url)).length, 0);

  // 再次 reconfirm 并确认解除 → 退出旧换包、清旧 replace 引用/选择/草稿，按 activeTrip 绑定新会话 s2。
  const confirmFlow = page.reconfirmContext();
  await flush(20);
  modals = modalCalls(env);
  assert.equal(modals.length, 2);
  await modals[1].opts.success({ confirm: true });
  await confirmFlow;
  await flush(170);
  assert.equal(pending.getPendingAction(), null, '确认后才解除 pending');
  assert.equal(page.data.replaceMode, false, '确认解除后退出旧换包模式');
  assert.equal(page.data.replaceItemId, '', '旧 replaceItemId 不遗留');
  assert.equal(page.data.replaceSessionId, '', '旧 replaceSessionId 不遗留');
  assert.equal(page.data.selectedKey, '', '旧选择不遗留');
  assert.equal(page.data.selectedBucket, null);
  assert.equal(page.data.selectedSummary, null);
  assert.equal(page._draft, null, '旧换包草稿不遗留');
  assert.deepEqual(
    page._frozen && {
      sessionId: page._frozen.sessionId,
      tripId: page._frozen.tripId,
      tripVehicleNo: page._frozen.tripVehicleNo,
      tripNo: page._frozen.tripNo,
    },
    { sessionId: 's2', tripId: 'trip-2', tripVehicleNo: '沪B22222', tripNo: 3 },
    '解除后按 context.activeTrip 绑定当前活动趟新会话，不冻结旧趟',
  );
  assert.equal(page.data.context.tripLabel, '第 3 趟');
  assert.equal(page.data.context.vehicleNo, '沪B22222');
  assert.equal(page.data.contextChanged, '');

  const replaceRequests = server.state.requests.filter((r) => /\/replace$/.test(r.url));
  assert.ok(replaceRequests.length >= 2, '原 replace 写入与核对重放均使用旧 s1 原 replace 路由');
  replaceRequests.forEach((r) => {
    assert.match(r.url, /\/work-sessions\/s1\/items\/item-old\/replace$/);
    assert.equal(r.header['Idempotency-Key'], held.idempotencyKey, '一直复用原 replace key，不新造');
    assert.deepEqual(r.data, held.body, '重放保持原正文（含 guard/原桶选择）');
  });
  const sessionPosts = server.state.writes.filter((w) => /\/work-sessions$/.test(w.url));
  assert.equal(sessionPosts.length, 1);
  assert.deepEqual(sessionPosts[0].data, { expectedTripId: 'trip-2', expectedTripVehicleNo: '沪B22222' });
  assert.equal(
    server.state.writes.some((w) => /replace/.test(w.url) && !/\/work-sessions\/s1\//.test(w.url)),
    false,
    '旧趟 replace 只在旧 s1 上收到 409，从未被当作成功写入或改挂新趟',
  );
  assert.equal(Boolean(page.data.result && page.data.result.state === 'applied'), false);
  assert.equal(page.data.completed, false);

  // 之后只能在新趟重新选择并新增；旧换包引用/旧选择不会进入请求。
  selectFirstBucket(page, 1);
  await page.plusBucket({ currentTarget: { dataset: { key: page.data.buckets[0].key } } });
  await flush(130);
  assert.equal(page.data.actionError, '');
  assert.equal(page.data.result.tone, 'success');
  const s2Writes = server.state.writes.filter((w) => /\/s2\/items$/.test(w.url));
  assert.equal(s2Writes.length, 1);
  assert.equal(s2Writes[0].data.entryMethod, 'select');
  assert.equal(s2Writes[0].data.pieceCount, 1);
  assert.equal(s2Writes[0].data.expectedTripId, 'trip-2');
  assert.equal(s2Writes[0].data.expectedTripVehicleNo, '沪B22222');
  assert.equal(s2Writes[0].url.includes('item-old'), false);
  assert.equal(s2Writes[0].url.endsWith('/replace'), false);
  assert.equal(server.state.writes.filter((w) => /replace/.test(w.url) && !/\/work-sessions\/s1\//.test(w.url)).length, 0);
});
