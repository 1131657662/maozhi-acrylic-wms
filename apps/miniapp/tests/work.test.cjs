const { test, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const { installWx, okResponse, errorResponse, queueResponder, requests } = require('./helpers.cjs');
const workClient = require('../utils/work-client');
const pending = require('../utils/pending-action');
const recovery = require('../utils/work-recovery');
const { newUuid, isUuid } = require('../utils/uuid');

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

beforeEach(() => {
  pending.clearPendingAction();
});

afterEach(() => {
  pending.clearPendingAction();
  delete global.wx;
});

function makeWorkList(items, sessionId = 's1') {
  return {
    session: {
      id: sessionId,
      orderId: 'order-1',
      tripId: null,
      tripNo: null,
      attemptNo: 1,
      version: 0,
      status: 'open',
      createdBy: 'operator1',
      createdAt: '2026-12-19T10:00:00.000Z',
      closedBy: null,
      closedAt: null,
      updatedAt: '2026-12-19T10:00:00.000Z',
    },
    order: {
      id: 'order-1',
      orderNo: 'OUT-001',
      status: 'open',
      ownerCode: 'S0001',
      ownerName: '来货方甲',
      warehouseCode: 'WH1',
      customerName: '收货方甲',
    },
    lines: [],
    items,
    events: [],
    summary: {
      itemCount: items.filter((item) => item.status === 'active').length,
      packages: 0,
      weightGrams: 0,
      pendingReview: { itemCount: 0, packages: 0, weightGrams: 0 },
    },
  };
}

function makeItem(overrides = {}) {
  return Object.assign(
    {
      id: 'item-1',
      sessionId: 's1',
      orderId: 'order-1',
      lineId: 'line-1',
      lineNo: 1,
      ownerCode: 'S0001',
      ownerName: '来货方甲',
      productCode: 'P1',
      productName: '腈纶短纤',
      productModel: '3D',
      batchId: null,
      batchNo: null,
      grade: null,
      barcode: '0012aB',
      unitWeightGrams: 25000,
      pieceCount: 1,
      weightGrams: 25000,
      weightSource: 'catalog',
      catalogVersion: 1,
      catalogWeightGrams: 25000,
      scanFactId: null,
      source: 'miniapp',
      entryMethod: 'scan',
      status: 'active',
      syncStatus: 'uploaded',
      replacesItemId: null,
      replacedByItemId: null,
      clientKey: 'client-key-1',
      revokeReason: null,
      recordedBy: 'operator1',
      recordedAt: '2026-12-19T10:01:00.000Z',
      endedBy: null,
      endedAt: null,
    },
    overrides,
  );
}

function addActionFromDraft(draft, orderId = 'order-1', sessionId = 's1') {
  return {
    type: 'addItem',
    orderId,
    sessionId,
    lineId: draft.body.lineId,
    clientKey: draft.clientKey,
    idempotencyKey: draft.clientKey,
    body: draft.body,
    createdAt: '2026-12-19T10:00:00.000Z',
  };
}

test('UUID 稳定生成 RFC4122 v4 形状且批量不重复', () => {
  const values = new Set();
  for (let i = 0; i < 300; i += 1) {
    const id = newUuid();
    assert.match(id, UUID_RE);
    assert.equal(isUuid(id), true);
    values.add(id);
  }
  assert.equal(values.size, 300);
  assert.equal(isUuid('not-a-uuid'), false);
});

test('纯恢复判定：同 clientKey 同正文幂等，不同正文冲突，撤回/替换不复活', () => {
  const draft = workClient.buildBarcodeDraft('line-1', '0012aB', 'scan');
  const action = addActionFromDraft(draft);
  const item = makeItem({ clientKey: draft.clientKey, barcode: '0012aB', unitWeightGrams: 25000 });
  assert.equal(recovery.bodyMatchesItem(action, item), true);
  assert.equal(recovery.bodyMatchesItem(action, { ...item, barcode: '0012ab' }), false);
  assert.equal(recovery.bodyMatchesItem(action, { ...item, pieceCount: 2 }), false);
  assert.equal(recovery.bodyMatchesItem(action, { ...item, lineId: 'line-2' }), false);
  assert.equal(recovery.bodyMatchesItem(action, { ...item, entryMethod: 'manual' }), false);
  assert.equal(recovery.bodyMatchesItem(action, { ...item, sessionId: 's2' }), false);

  const list = { items: [item] };
  assert.deepEqual(recovery.classifyRecoveredItem(action, list).state, 'received');
  assert.equal(recovery.classifyRecoveredItem(action, list).pendingReview, false);
  assert.equal(
    recovery.classifyRecoveredItem(action, { items: [{ ...item, reviewStatus: 'pending' }] }).pendingReview,
    true,
  );
  assert.equal(recovery.classifyRecoveredItem(action, { items: [{ ...item, barcode: 'OTHER' }] }).state, 'conflict');
  assert.equal(recovery.classifyRecoveredItem(action, { items: [] }).state, 'not_found');
  assert.equal(recovery.classifyRecoveredItem(action, { items: [{ ...item, status: 'revoked' }] }).state, 'history');
  assert.equal(recovery.classifyRecoveredItem(action, { items: [{ ...item, status: 'replaced' }] }).state, 'history');

  const selectDraft = workClient.buildSelectDraft(
    'line-1',
    { batchId: 'batch-1', grade: ' A ', pieceWeightGrams: 25300, pieces: 3 },
    2,
  );
  assert.deepEqual(selectDraft.body, {
    lineId: 'line-1',
    barcode: null,
    entryMethod: 'select',
    pieceCount: 2,
    unitWeightGrams: 25300,
    scanFactId: null,
    clientKey: selectDraft.clientKey,
    bucket: { batchId: 'batch-1', grade: 'A', pieceWeightGrams: 25300 },
  });
  const selectAction = addActionFromDraft(selectDraft);
  const selectItem = makeItem({
    clientKey: selectDraft.clientKey,
    barcode: null,
    entryMethod: 'select',
    batchId: 'batch-1',
    batchNo: 'B1',
    grade: 'A',
    unitWeightGrams: 25300,
    pieceCount: 2,
    weightGrams: 50600,
    weightSource: 'manual',
  });
  assert.equal(recovery.bodyMatchesItem(selectAction, selectItem), true);
  assert.equal(recovery.bodyMatchesItem(selectAction, { ...selectItem, grade: 'B' }), false);
  assert.equal(recovery.bodyMatchesItem(selectAction, { ...selectItem, batchId: 'batch-2' }), false);
  assert.equal(recovery.bodyMatchesItem(selectAction, { ...selectItem, unitWeightGrams: 25000 }), false);
  assert.equal(
    recovery.bodyMatchesItem(
      selectAction,
      { ...selectItem, grade: null },
    ),
    false,
  );
  const gradeNullDraft = workClient.buildSelectDraft(
    'line-1',
    { batchId: null, grade: '  ', pieceWeightGrams: 25000, pieces: 2 },
    1,
  );
  assert.equal(gradeNullDraft.body.bucket.grade, null);
  assert.equal(gradeNullDraft.body.bucket.batchId, null);
});

test('纯恢复判定：撤回/换包按目标状态和替换关联核对', () => {
  const revokeAction = {
    type: 'revoke',
    orderId: 'order-1',
    sessionId: 's1',
    itemId: 'item-1',
    idempotencyKey: newUuid(),
    body: null,
  };
  const active = makeItem();
  assert.equal(recovery.verifyActionFromList(revokeAction, { items: [active] }).state, 'not_applied');
  assert.equal(
    recovery.verifyActionFromList(revokeAction, { items: [{ ...active, status: 'revoked' }] }).state,
    'resolved',
  );
  assert.equal(
    recovery.verifyActionFromList(revokeAction, { items: [{ ...active, status: 'replaced' }] }).state,
    'resolved',
  );
  assert.equal(recovery.verifyActionFromList(revokeAction, { items: [] }).state, 'conflict');

  const draft = workClient.buildBarcodeDraft('line-1', 'NEW-01', 'manual');
  const replaceAction = {
    type: 'replace',
    orderId: 'order-1',
    sessionId: 's1',
    itemId: 'old-1',
    clientKey: draft.clientKey,
    idempotencyKey: draft.clientKey,
    body: { reason: '破损', item: draft.body },
  };
  const oldItem = makeItem({ id: 'old-1', clientKey: 'old-client', barcode: 'OLD-01' });
  const newItem = makeItem({
    id: 'new-1',
    clientKey: draft.clientKey,
    barcode: 'NEW-01',
    entryMethod: 'manual',
    replacesItemId: 'old-1',
  });
  assert.equal(
    recovery.verifyActionFromList(replaceAction, { items: [oldItem] }).state,
    'not_applied',
  );
  assert.equal(
    recovery.verifyActionFromList(replaceAction, {
      items: [{ ...oldItem, status: 'replaced', replacedByItemId: 'new-1' }, newItem],
    }).state,
    'applied',
  );
  assert.equal(
    recovery.verifyActionFromList(replaceAction, {
      items: [{ ...oldItem, status: 'replaced', replacedByItemId: 'other-item' }, newItem],
    }).state,
    'conflict',
  );
  assert.equal(
    recovery.verifyActionFromList(replaceAction, {
      items: [{ ...oldItem, status: 'replaced', replacedByItemId: 'new-1' }, { ...newItem, barcode: 'DIFFERENT' }],
    }).state,
    'conflict',
  );
  assert.equal(
    recovery.verifyActionFromList(replaceAction, {
      items: [{ ...oldItem, status: 'revoked' }, newItem],
    }).state,
    'conflict',
  );
});

test('ensureSession 必要且只传空正文、不传 newAttempt，幂等键为 UUID', async () => {
  const queue = queueResponder([
    { response: okResponse({ outcome: 'applied', list: makeWorkList([], 'sess-1') }) },
  ]);
  const env = installWx({ storage: { session: 'fixture-token' }, onRequest: queue.responder });
  const result = await workClient.ensureSession('order-1');
  assert.equal(result.state, 'received');
  assert.equal(result.sessionId, 'sess-1');
  const req = requests(env.calls)[0].opts;
  assert.equal(req.method, 'POST');
  assert.match(req.url, /\/outbound\/order-1\/work-sessions$/);
  assert.deepEqual(req.data, {});
  assert.equal('newAttempt' in req.data, false);
  assert.match(req.header['Idempotency-Key'], UUID_RE);
  assert.equal(req.header.Authorization, 'Bearer fixture-token');
  assert.equal(pending.getPendingAction(), null);
});

test('创建作业次结果未知时保留原 key/正文，再次进入同单用原 Idempotency-Key 重试', async () => {
  let firstKey = '';
  const queue = queueResponder([
    (options) => {
      firstKey = options.header['Idempotency-Key'];
      options.fail({ errMsg: 'request:fail timeout' });
    },
    (options) => {
      assert.equal(options.header['Idempotency-Key'], firstKey);
      assert.deepEqual(options.data, {});
      options.success(okResponse({ outcome: 'applied', list: makeWorkList([], 'sess-2') }));
    },
    { response: okResponse(makeWorkList([], 'sess-2')) },
  ]);
  const env = installWx({ storage: { session: 'fixture-token' }, onRequest: queue.responder });
  await assert.rejects(workClient.ensureSession('order-1'), (error) => {
    assert.equal(error.code, 'TIMEOUT');
    assert.equal(error.outcomeUnknown, true);
    return true;
  });
  const unresolved = pending.getPendingAction();
  assert.equal(unresolved.type, 'createSession');
  assert.equal(unresolved.idempotencyKey, firstKey);
  assert.equal('newAttempt' in unresolved.body, false);

  const retried = await workClient.ensureSession('order-1');
  assert.equal(retried.sessionId, 'sess-2');
  const reqs = requests(env.calls);
  assert.equal(reqs.length, 3);
  assert.equal(reqs[1].opts.method, 'POST');
  assert.equal(reqs[1].opts.header['Idempotency-Key'], firstKey);
  assert.equal(reqs[2].opts.method, 'GET');
  assert.match(reqs[2].opts.url, /\/outbound\/order-1\/work-list$/);
  assert.equal(retried.replayed, true);
  assert.ok(retried.latestList);
  assert.equal(pending.getPendingAction(), null);
});

test('扫码新增：显式 lineId/barcode 原文/entryMethod/scanFactId:null/clientKey，成功后刷新当前清单', async () => {
  const barcode = '0012aB';
  const draft = workClient.buildBarcodeDraft('line-1', barcode, 'scan');
  assert.match(draft.clientKey, UUID_RE);
  assert.deepEqual(draft.body, {
    lineId: 'line-1',
    barcode,
    entryMethod: 'scan',
    pieceCount: 1,
    scanFactId: null,
    clientKey: draft.clientKey,
  });
  const item = makeItem({ clientKey: draft.clientKey, barcode, entryMethod: 'scan' });
  const queue = queueResponder([
    { response: okResponse({ outcome: 'applied', list: makeWorkList([], 's1') }) },
    { response: okResponse({ outcome: 'applied', list: makeWorkList([item], 's1') }) },
    { response: okResponse(makeWorkList([item], 's1')) },
  ]);
  const env = installWx({ storage: { session: 'tok' }, onRequest: queue.responder });
  const session = await workClient.ensureSession('order-1');
  const outcome = await workClient.addItem('order-1', session.sessionId, draft.body);
  assert.equal(outcome.state, 'received');
  assert.equal(outcome.item.id, 'item-1');
  assert.equal(pending.getPendingAction(), null);
  const reqs = requests(env.calls);
  assert.equal(reqs.length, 3);
  const post = reqs[1].opts;
  assert.equal(post.method, 'POST');
  assert.match(post.url, /\/outbound\/order-1\/work-sessions\/s1\/items$/);
  assert.deepEqual(post.data, draft.body);
  assert.equal(post.header['Idempotency-Key'], draft.clientKey);
  assert.equal('bucket' in post.data, false);
  assert.equal('newAttempt' in post.data, false);
  assert.match(reqs[2].opts.url, /\/outbound\/order-1\/work-list\?sessionId=s1$/);
  assert.equal(reqs[2].opts.method, 'GET');
  const bodyText = JSON.stringify(post.data);
  assert.equal(bodyText.includes('/scan/plans'), false);
  assert.equal(bodyText.includes('newAttempt'), false);
});

test('选件重新增：使用实际桶对象与一致件重，不携带计划批号/等级，按 clientKey 核对成功', async () => {
  const draft = workClient.buildSelectDraft(
    'line-1',
    { batchId: 'batch-actual', grade: 'A', pieceWeightGrams: 25300, pieces: 4 },
    2,
  );
  const item = makeItem({
    clientKey: draft.clientKey,
    barcode: null,
    entryMethod: 'select',
    batchId: 'batch-actual',
    batchNo: 'B-ACTUAL',
    grade: 'A',
    unitWeightGrams: 25300,
    pieceCount: 2,
    weightGrams: 50600,
    weightSource: 'manual',
  });
  const queue = queueResponder([
    { response: okResponse({ outcome: 'applied', list: makeWorkList([], 's1') }) },
    { response: okResponse({ outcome: 'applied', list: makeWorkList([item], 's1') }) },
    { response: okResponse(makeWorkList([item], 's1')) },
  ]);
  const env = installWx({ storage: { session: 'tok' }, onRequest: queue.responder });
  const session = await workClient.ensureSession('order-1');
  const outcome = await workClient.addItem('order-1', session.sessionId, draft.body);
  assert.equal(outcome.state, 'received');
  const post = requests(env.calls)[1].opts;
  assert.deepEqual(post.data, {
    lineId: 'line-1',
    barcode: null,
    entryMethod: 'select',
    pieceCount: 2,
    unitWeightGrams: 25300,
    scanFactId: null,
    clientKey: draft.clientKey,
    bucket: { batchId: 'batch-actual', grade: 'A', pieceWeightGrams: 25300 },
  });
  assert.equal(post.data.unitWeightGrams, post.data.bucket.pieceWeightGrams);
  assert.equal(post.header['Idempotency-Key'], draft.clientKey);
  assert.equal('newAttempt' in post.data, false);
  assert.equal('weightSource' in post.data, false);
});

test('新增结果超时未知：先 GET work-list 按 clientKey 核对上下文，命中有效项后清除未确认且不重复 POST', async () => {
  const draft = workClient.buildBarcodeDraft('line-1', '0012aB', 'scan');
  const item = makeItem({ clientKey: draft.clientKey, barcode: '0012aB' });
  const queue = queueResponder([
    { response: okResponse({ outcome: 'applied', list: makeWorkList([], 's1') }) },
    { fail: 'request:fail timeout' },
    { response: okResponse(makeWorkList([item], 's1')) },
  ]);
  const env = installWx({ storage: { session: 'tok' }, onRequest: queue.responder });
  const session = await workClient.ensureSession('order-1');
  await assert.rejects(workClient.addItem('order-1', session.sessionId, draft.body), (error) => {
    assert.equal(error.code, 'TIMEOUT');
    assert.equal(error.outcomeUnknown, true);
    return true;
  });
  const unresolved = pending.getPendingAction();
  assert.equal(unresolved.type, 'addItem');
  assert.equal(unresolved.idempotencyKey, draft.clientKey);
  assert.deepEqual(unresolved.body, draft.body);
  const postsBefore = requests(env.calls).filter((r) => r.opts.method === 'POST' && r.opts.url.endsWith('/items'));
  assert.equal(postsBefore.length, 1);

  const verified = await workClient.verifyPendingAction();
  assert.equal(verified.state, 'received');
  assert.equal(verified.item.id, 'item-1');
  assert.equal(pending.getPendingAction(), null);
  const reqs = requests(env.calls);
  assert.equal(reqs.length, 3);
  assert.equal(reqs[2].opts.method, 'GET');
  assert.match(reqs[2].opts.url, /\/outbound\/order-1\/work-list\?sessionId=s1$/);
  assert.equal(
    requests(env.calls).filter((r) => r.opts.method === 'POST' && r.opts.url.endsWith('/items')).length,
    1,
  );
});

test('新增结果未知且同 clientKey 正文不同：冲突保留原输入与待确认，不判成功、不重试', async () => {
  const draft = workClient.buildBarcodeDraft('line-1', '0012aB', 'scan');
  const action = addActionFromDraft(draft);
  pending.savePendingAction(action);
  const different = makeItem({ clientKey: draft.clientKey, barcode: 'DIFFERENT', entryMethod: 'manual' });
  const queue = queueResponder([{ response: okResponse(makeWorkList([different], 's1')) }]);
  installWx({ storage: { session: 'tok' }, onRequest: queue.responder });
  const result = await workClient.verifyPendingAction();
  assert.equal(result.state, 'conflict');
  assert.equal(result.item.id, 'item-1');
  assert.ok(pending.getPendingAction());
  assert.equal(pending.getPendingAction().idempotencyKey, action.idempotencyKey);
});

test('新增结果未知且清单为已撤回/已替换：按历史保留，不复活、不重试', async () => {
  const draft = workClient.buildBarcodeDraft('line-1', '0012aB', 'scan');
  pending.savePendingAction(addActionFromDraft(draft));
  const revokedItem = makeItem({ clientKey: draft.clientKey, barcode: '0012aB', status: 'revoked' });
  const queue = queueResponder([{ response: okResponse(makeWorkList([revokedItem], 's1')) }]);
  const env = installWx({ storage: { session: 'tok' }, onRequest: queue.responder });
  const result = await workClient.verifyPendingAction();
  assert.equal(result.state, 'history');
  assert.equal(result.item.status, 'revoked');
  assert.equal(pending.getPendingAction(), null);
  assert.equal(requests(env.calls).length, 1);
  assert.equal(requests(env.calls)[0].opts.method, 'GET');
});

test('清单未查到原记录：使用原 Idempotency-Key 与原正文重试，随后重新 GET 当前清单', async () => {
  const draft = workClient.buildBarcodeDraft('line-1', '0012aB', 'manual');
  const action = addActionFromDraft(draft);
  pending.savePendingAction(action);
  const item = makeItem({ clientKey: draft.clientKey, barcode: '0012aB', entryMethod: 'manual' });
  const queue = queueResponder([
    { response: okResponse(makeWorkList([], 's1')) },
    { response: okResponse({ outcome: 'applied', list: makeWorkList([], 's1') }) },
    { response: okResponse(makeWorkList([item], 's1')) },
  ]);
  const env = installWx({ storage: { session: 'tok' }, onRequest: queue.responder });
  const result = await workClient.retryPendingAction();
  assert.equal(result.state, 'received');
  assert.equal(result.item.id, 'item-1');
  assert.equal(pending.getPendingAction(), null);
  const reqs = requests(env.calls);
  assert.equal(reqs.length, 3);
  assert.equal(reqs[0].opts.method, 'GET');
  assert.equal(reqs[1].opts.method, 'POST');
  assert.match(reqs[1].opts.url, /\/outbound\/order-1\/work-sessions\/s1\/items$/);
  assert.equal(reqs[1].opts.header['Idempotency-Key'], action.idempotencyKey);
  assert.deepEqual(reqs[1].opts.data, action.body);
  assert.equal(reqs[2].opts.method, 'GET');
  assert.match(reqs[2].opts.url, /\/work-list\?sessionId=s1$/);
});

test('存在待确认动作时阻止新建作业次或新增，不静默丢弃也不新造 key', async () => {
  const firstDraft = workClient.buildBarcodeDraft('line-1', '0012aB', 'scan');
  const action = addActionFromDraft(firstDraft);
  pending.savePendingAction(action);
  const env = installWx({
    storage: { session: 'tok' },
    onRequest: () => {
      throw new Error('待确认存在时不应发出新请求');
    },
  });
  const secondDraft = workClient.buildBarcodeDraft('line-1', '0099zz', 'manual');
  await assert.rejects(
    workClient.addItem('order-1', 's1', secondDraft.body),
    (error) => error.code === 'PENDING_ACTION_EXISTS',
  );
  await assert.rejects(
    workClient.ensureSession('order-1'),
    (error) => error.code === 'PENDING_ACTION_EXISTS',
  );
  assert.equal(requests(env.calls).length, 0);
  assert.deepEqual(pending.getPendingAction(), action);
  assert.notEqual(firstDraft.clientKey, secondDraft.clientKey);
});

test('待确认动作绑定原请求账号：其他账号不能重试或清除前人的未确认请求', async () => {
  const draft = workClient.buildBarcodeDraft('line-1', '0012aB', 'scan');
  const action = Object.assign(addActionFromDraft(draft), { actorUsername: 'operator1' });
  pending.savePendingAction(action);
  const env = installWx({
    storage: { session: 'other-token', maozhi_session_meta: { username: 'operator2' } },
    onRequest: () => {
      throw new Error('不同账号不应发出恢复请求');
    },
  });
  await assert.rejects(workClient.verifyPendingAction(), (error) => {
    assert.equal(error.code, 'PENDING_ACTOR_MISMATCH');
    return true;
  });
  await assert.rejects(workClient.retryPendingAction(), (error) => {
    assert.equal(error.code, 'PENDING_ACTOR_MISMATCH');
    return true;
  });
  assert.equal(requests(env.calls).length, 0);
  assert.deepEqual(pending.getPendingAction(), action);
  assert.equal(action.actorUsername, 'operator1');
});

test('明确 4xx 失败不是已保存：清除本次待确认并保留错误码/中文原因', async () => {
  const draft = workClient.buildBarcodeDraft('line-1', 'UNKNOWN', 'scan');
  const queue = queueResponder([
    { response: okResponse({ outcome: 'applied', list: makeWorkList([], 's1') }) },
    { response: errorResponse(422, 'UNKNOWN_BARCODE', '当前货主发布目录未找到该条码') },
  ]);
  installWx({ storage: { session: 'tok' }, onRequest: queue.responder });
  const session = await workClient.ensureSession('order-1');
  await assert.rejects(workClient.addItem('order-1', session.sessionId, draft.body), (error) => {
    assert.equal(error.code, 'UNKNOWN_BARCODE');
    assert.equal(error.status, 422);
    assert.equal(error.message, '当前货主发布目录未找到该条码');
    assert.equal(error.outcomeUnknown, false);
    return true;
  });
  assert.equal(pending.getPendingAction(), null);

  const conflictDraft = workClient.buildBarcodeDraft('line-1', '0012aB', 'manual');
  const queue2 = queueResponder([
    { response: okResponse({ outcome: 'applied', list: makeWorkList([], 's1') }) },
    {
      response: errorResponse(
        409,
        'CLIENT_KEY_CONFLICT',
        '该记录标识已用于不同的作业内容，请刷新核对后再提交',
      ),
    },
  ]);
  installWx({ storage: { session: 'tok' }, onRequest: queue2.responder });
  await workClient.ensureSession('order-1');
  await assert.rejects(workClient.addItem('order-1', 's1', conflictDraft.body), (error) => {
    assert.equal(error.code, 'CLIENT_KEY_CONFLICT');
    assert.equal(error.status, 409);
    return true;
  });
  assert.equal(pending.getPendingAction(), null);
});

test('撤回结果未知：先核对目标状态；未生效则用原 key 重试 DELETE，已撤回则不再调用', async () => {
  const key = newUuid();
  const action = {
    type: 'revoke',
    orderId: 'order-1',
    sessionId: 's1',
    itemId: 'item-1',
    reason: null,
    body: null,
    idempotencyKey: key,
  };
  pending.savePendingAction(action);
  const active = makeItem({ id: 'item-1' });
  const revoked = { ...active, status: 'revoked' };
  const queue = queueResponder([
    { response: okResponse(makeWorkList([active], 's1')) },
    { response: okResponse({ outcome: 'applied', list: makeWorkList([revoked], 's1') }) },
    { response: okResponse(makeWorkList([revoked], 's1')) },
  ]);
  const env = installWx({ storage: { session: 'tok' }, onRequest: queue.responder });
  const outcome = await workClient.retryPendingAction();
  assert.equal(outcome.state, 'resolved');
  assert.equal(pending.getPendingAction(), null);
  const reqs = requests(env.calls);
  assert.equal(reqs.length, 3);
  assert.equal(reqs[0].opts.method, 'GET');
  assert.equal(reqs[1].opts.method, 'DELETE');
  assert.match(reqs[1].opts.url, /\/outbound\/order-1\/work-sessions\/s1\/items\/item-1$/);
  assert.equal(reqs[1].opts.header['Idempotency-Key'], key);
  assert.equal(reqs[2].opts.method, 'GET');
  assert.equal(reqs.filter((r) => r.opts.method === 'DELETE').length, 1);
});

test('撤回结果未知但清单已显示撤回：核验后直接清除，不重复 DELETE', async () => {
  const key = newUuid();
  pending.savePendingAction({
    type: 'revoke',
    orderId: 'order-1',
    sessionId: 's1',
    itemId: 'item-1',
    reason: null,
    body: null,
    idempotencyKey: key,
  });
  const revoked = makeItem({ id: 'item-1', status: 'revoked' });
  const queue = queueResponder([{ response: okResponse(makeWorkList([revoked], 's1')) }]);
  const env = installWx({ storage: { session: 'tok' }, onRequest: queue.responder });
  const result = await workClient.verifyPendingAction();
  assert.equal(result.state, 'resolved');
  assert.equal(pending.getPendingAction(), null);
  assert.equal(requests(env.calls).length, 1);
  assert.equal(requests(env.calls)[0].opts.method, 'GET');
});

test('换包结果未知：先核对替换关联，未生效才用原 key/原正文重试 POST replace', async () => {
  const oldItem = makeItem({ id: 'old-1', clientKey: 'old-client', barcode: 'OLD-01' });
  const draft = workClient.buildBarcodeDraft('line-1', 'NEW-01', 'manual');
  const action = {
    type: 'replace',
    orderId: 'order-1',
    sessionId: 's1',
    itemId: 'old-1',
    clientKey: draft.clientKey,
    idempotencyKey: draft.clientKey,
    body: { reason: '破损', item: draft.body },
  };
  pending.savePendingAction(action);
  const newItem = makeItem({
    id: 'new-1',
    clientKey: draft.clientKey,
    barcode: 'NEW-01',
    entryMethod: 'manual',
    replacesItemId: 'old-1',
  });
  const replacedOld = { ...oldItem, status: 'replaced', replacedByItemId: 'new-1' };
  const queue = queueResponder([
    { response: okResponse(makeWorkList([oldItem], 's1')) },
    { response: okResponse({ outcome: 'applied', list: makeWorkList([replacedOld, newItem], 's1') }) },
    { response: okResponse(makeWorkList([replacedOld, newItem], 's1')) },
  ]);
  const env = installWx({ storage: { session: 'tok' }, onRequest: queue.responder });
  const outcome = await workClient.retryPendingAction();
  assert.equal(outcome.state, 'applied');
  assert.equal(outcome.oldItem.id, 'old-1');
  assert.equal(outcome.item.id, 'new-1');
  assert.equal(pending.getPendingAction(), null);
  const reqs = requests(env.calls);
  assert.equal(reqs.length, 3);
  assert.equal(reqs[1].opts.method, 'POST');
  assert.match(reqs[1].opts.url, /\/outbound\/order-1\/work-sessions\/s1\/items\/old-1\/replace$/);
  assert.equal(reqs[1].opts.header['Idempotency-Key'], draft.clientKey);
  assert.deepEqual(reqs[1].opts.data, action.body);
  assert.equal(reqs.filter((r) => r.opts.method === 'POST').length, 1);

  // 已生效的换包核验后直接清除，不重复 POST。
  pending.savePendingAction(action);
  const queue2 = queueResponder([
    { response: okResponse(makeWorkList([replacedOld, newItem], 's1')) },
  ]);
  const env2 = installWx({ storage: { session: 'tok' }, onRequest: queue2.responder });
  const verified = await workClient.verifyPendingAction();
  assert.equal(verified.state, 'applied');
  assert.equal(pending.getPendingAction(), null);
  assert.equal(requests(env2.calls).length, 1);
  assert.equal(requests(env2.calls)[0].opts.method, 'GET');
});
