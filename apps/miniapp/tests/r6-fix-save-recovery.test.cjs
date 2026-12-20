/**
 * P13-WX R6.1 / F-R6-02：saveWorkList 结果未知后的原 key replay-first 权威恢复。
 *
 * 本文件用内存“权威后端替身”模拟真实 save 端点的关键顺序（与
 * apps/api/src/features/work-list/commands.ts saveWorkList 对齐）：
 *   1) 先按原账号 + 原 Idempotency-Key 查原命令：同键同正文返回原结果（即使原响应在传输中丢失）；
 *      同键异正文 409 IDEMPOTENCY_CONFLICT；
 *   2) 未命中才检查原趟 guard（不匹配 → 409 WORK_TRIP_CHANGED + idempotencyChecked:true）；
 *   3) 再检查清单版本（不匹配 → 409 WORK_LIST_CONFLICT，原请求未执行且不写任何数据）；
 *   4) 全部通过才在同一事务内应用 operations、版本 +1、记录 list.saved 事件与原操作人/时间。
 * GET work-list 只代表“当前最新快照”，允许被其他操作者继续改变；客户端不得用快照推断原保存结果。
 */
const { test, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { installWx, okResponse, errorResponse } = require('./helpers.cjs');
const { STORAGE_KEYS } = require('../utils/constants');

const ROOT = path.join(__dirname, '..');
const MODULES = [
  'utils/pending-action',
  'utils/work-client',
  'utils/pending-messages',
  'utils/pending-release',
  'utils/request',
];

const ORDER_ID = 'order-1';
const SESSION_ID = 'sess-1';
const ITEM_A = '11111111-1111-4111-8111-111111111111';
const ITEM_B = '22222222-2222-4222-8222-222222222222';
const REPLACEMENT_ID = '99999999-9999-4999-8999-999999999999';
const GUARD = { expectedTripId: 'trip-1', expectedTripVehicleNo: '沪A12345' };
const SAVE_TIME = '2026-12-20T03:00:10.000Z';
const OTHER_TIME = '2026-12-20T03:00:05.000Z';

function freshModules() {
  for (const rel of MODULES) delete require.cache[require.resolve(path.join(ROOT, rel))];
  return {
    pending: require('../utils/pending-action'),
    workClient: require('../utils/work-client'),
    messages: require('../utils/pending-messages'),
    pendingRelease: require('../utils/pending-release'),
  };
}

afterEach(() => {
  if (global.wx) {
    try {
      freshModules().pending.clearPendingAction();
    } catch (error) {
      // 清理测试夹具即可。
    }
  }
  delete global.wx;
});

function makeItem(id, overrides = {}) {
  return Object.assign(
    {
      id,
      sessionId: SESSION_ID,
      orderId: ORDER_ID,
      lineId: 'line-1',
      lineNo: 1,
      productName: '腈纶短纤',
      barcode: null,
      entryMethod: 'select',
      batchId: 'batch-1',
      batchNo: 'B1',
      grade: 'A',
      unitWeightGrams: 320000,
      pieceCount: 2,
      weightGrams: 640000,
      status: 'active',
      reviewStatus: null,
      recordedBy: 'operator1',
      recordedAt: '2026-12-20T02:00:00.000Z',
      endedBy: null,
      endedAt: null,
      revokeReason: null,
      replacesItemId: null,
      replacedByItemId: null,
      clientKey: `client-${id}`,
    },
    overrides,
  );
}

function makeOperations() {
  return [
    { type: 'remove', itemId: ITEM_A, reason: null },
    { type: 'remove', itemId: ITEM_B, reason: null },
  ];
}

function clone(value) {
  return value === undefined ? undefined : JSON.parse(JSON.stringify(value));
}

function snapshotState(state) {
  return clone({
    items: state.items,
    version: state.version,
    events: state.events,
    inventoryLedger: state.inventoryLedger,
  });
}

function makeList(state) {
  return {
    session: {
      id: SESSION_ID,
      orderId: ORDER_ID,
      tripId: state.activeTrip ? state.activeTrip.id : null,
      tripNo: state.activeTrip ? state.activeTrip.tripNo : null,
      tripVehicleNo: state.activeTrip ? state.activeTrip.vehicleNo : '',
      attemptNo: 1,
      status: state.sessionStatus,
      version: state.version,
      updatedAt: SAVE_TIME,
    },
    order: {
      id: ORDER_ID,
      orderNo: 'OUT-001',
      status: 'open',
      customerName: '收货方甲',
      vehicleNo: '沪A12345',
    },
    lines: [{ id: 'line-1', lineNo: 1, productName: '腈纶短纤' }],
    items: clone(state.items),
    events: clone(state.events),
    summary: {
      itemCount: state.items.filter((item) => item.status === 'active').length,
      packages: 0,
      weightGrams: 0,
      pendingReview: { itemCount: 0, packages: 0, weightGrams: 0 },
    },
  };
}

/** 权威后端替身：只实现恢复链路涉及的 GET work-list 与 POST save。 */
function createAuthority(options = {}) {
  const state = {
    items: (options.items || [makeItem(ITEM_A), makeItem(ITEM_B)]).map((item) => Object.assign({}, item)),
    version: 0,
    activeTrip: { id: 'trip-1', tripNo: 1, vehicleNo: '沪A12345' },
    sessionStatus: 'open',
    commands: new Map(),
    events: [],
    inventoryLedger: [],
    inventoryWrites: [],
    requests: [],
    saveRequests: [],
    saveFailMode: null, // 'timeout' | 'network' | '500' | 'apply_then_timeout'
    saveReject: null, // { status, code, message }
    listFailMode: null, // '500'
    beforeListGet: null,
  };

  function reply(opts, data) {
    opts.success(okResponse(data));
  }
  function replyError(opts, status, code, message, extra) {
    opts.success(errorResponse(status, code, message, extra || {}));
  }
  function remember(key, payload, data) {
    state.commands.set(key, { payload, response: okResponse(data) });
  }
  function applyOperations(operations, actor) {
    const next = state.items.map((item) => Object.assign({}, item));
    let applied = 0;
    for (const op of operations || []) {
      if (op.type === 'remove') {
        const index = next.findIndex((item) => item.id === op.itemId && item.sessionId === SESSION_ID);
        if (index < 0) throw Object.assign(new Error('作业项不存在'), { status: 404, code: 'NOT_FOUND' });
        if (next[index].status === 'replaced') {
          throw Object.assign(new Error('该作业项已撤回或已被替换，请刷新清单'), { status: 409, code: 'ITEM_NOT_ACTIVE' });
        }
        if (next[index].status === 'active') {
          next[index] = Object.assign({}, next[index], {
            status: 'revoked',
            revokeReason: op.reason || null,
            endedBy: actor,
            endedAt: SAVE_TIME,
          });
          applied += 1;
        }
      } else if (op.type === 'replace') {
        const index = next.findIndex((item) => item.id === op.itemId && item.sessionId === SESSION_ID);
        if (index < 0) throw Object.assign(new Error('作业项不存在'), { status: 404, code: 'NOT_FOUND' });
        if (next[index].status !== 'active') {
          throw Object.assign(new Error('该作业项已撤回或已被替换，请刷新清单'), { status: 409, code: 'ITEM_NOT_ACTIVE' });
        }
        const created = makeItem(REPLACEMENT_ID, {
          clientKey: op.item && op.item.clientKey,
          replacesItemId: op.itemId,
          endedBy: null,
          endedAt: null,
        });
        next[index] = Object.assign({}, next[index], {
          status: 'replaced',
          replacedByItemId: created.id,
          revokeReason: op.reason || null,
          endedBy: actor,
          endedAt: SAVE_TIME,
        });
        next.push(created);
        applied += 1;
      } else {
        throw Object.assign(new Error('不支持的操作'), { status: 422, code: 'VALIDATION_ERROR' });
      }
    }
    return { next, applied };
  }

  function handleSave(opts) {
    const key = opts.header && opts.header['Idempotency-Key'];
    const payload = JSON.stringify(opts.data === undefined ? null : opts.data);
    state.saveRequests.push({ key: key || null, payload, data: clone(opts.data) });
    // 1) replay-first：原账号由本替身的单一操作员作用域表达；同键同正文命中返回原结果。
    const existing = state.commands.get(key || '');
    if (existing) {
      if (existing.payload !== payload) {
        replyError(opts, 409, 'IDEMPOTENCY_CONFLICT', '该请求编号已用于不同内容');
        return;
      }
      opts.success(existing.response);
      return;
    }
    if (state.saveFailMode === 'timeout') {
      opts.fail({ errMsg: 'request:fail timeout' });
      return;
    }
    if (state.saveFailMode === 'network') {
      opts.fail({ errMsg: 'request:fail' });
      return;
    }
    if (state.saveFailMode === '500') {
      replyError(opts, 500, 'INTERNAL_ERROR', '服务暂时不可用');
      return;
    }
    if (state.saveReject) {
      replyError(opts, state.saveReject.status, state.saveReject.code, state.saveReject.message);
      return;
    }
    const body = opts.data || {};
    // 2) 原趟 guard：只在 replay 未命中后检查，拒绝带 idempotencyChecked:true。
    if (body.expectedTripId !== undefined || body.expectedTripVehicleNo !== undefined) {
      const active = state.activeTrip;
      const matches = Boolean(active) && active.id === body.expectedTripId && active.vehicleNo === body.expectedTripVehicleNo;
      if (!matches) {
        replyError(opts, 409, 'WORK_TRIP_CHANGED', '原作业趟次已变化（可能已换车、换趟或已确认/取消），请刷新核对后重新确认', {
          data: {
            expectedTripId: body.expectedTripId,
            expectedTripVehicleNo: body.expectedTripVehicleNo,
            activeTrip: active ? { id: active.id, tripNo: active.tripNo, vehicleNo: active.vehicleNo } : null,
            latestSession: {
              id: 'sess-latest',
              tripId: active ? active.id : null,
              tripNo: active ? active.tripNo : null,
              tripVehicleNo: active ? active.vehicleNo : '',
              status: 'open',
            },
            sessionId: SESSION_ID,
            idempotencyChecked: true,
          },
        });
        return;
      }
    }
    // 3) 版本乐观锁：版本不符明确拒绝，原请求未执行、不写任何项/事件/命令。
    if (body.version !== state.version) {
      replyError(opts, 409, 'WORK_LIST_CONFLICT', '作业清单已被其他端修改，请刷新核对后再保存', {
        data: { version: state.version },
      });
      return;
    }
    // 4) 原子应用。
    let appliedResult;
    try {
      appliedResult = applyOperations(body.operations, 'operator1');
    } catch (error) {
      replyError(opts, error.status || 422, error.code || 'VALIDATION_ERROR', error.message);
      return;
    }
    state.items = appliedResult.next;
    if (appliedResult.applied > 0) {
      state.version += 1;
      state.events.push({
        action: 'list.saved',
        actor: 'operator1',
        at: SAVE_TIME,
        detail: { version: state.version, operations: (body.operations || []).length, applied: appliedResult.applied },
      });
    }
    const data = { outcome: 'applied', list: makeList(state) };
    remember(key || '', payload, data);
    if (state.saveFailMode === 'apply_then_timeout') {
      // 事务已提交、原命令已保存，但响应在传输中丢失。
      opts.fail({ errMsg: 'request:fail timeout' });
      return;
    }
    reply(opts, data);
  }

  function handleList(opts) {
    if (typeof state.beforeListGet === 'function') {
      const hook = state.beforeListGet;
      state.beforeListGet = null;
      hook(state);
    }
    if (state.listFailMode === '500') {
      replyError(opts, 500, 'INTERNAL_ERROR', '服务暂时不可用');
      return;
    }
    reply(opts, makeList(state));
  }

  function handleRequest(opts) {
    const url = opts.url;
    const method = (opts.method || 'GET').toUpperCase();
    state.requests.push({
      method,
      url,
      data: clone(opts.data),
      header: clone(opts.header || {}),
    });
    if (method === 'POST' && new RegExp(`/outbound/${ORDER_ID}/work-sessions/${SESSION_ID}/save$`).test(url)) {
      handleSave(opts);
      return { abort() {} };
    }
    if (method === 'GET' && new RegExp(`/outbound/${ORDER_ID}/work-list(\\?|$)`).test(url)) {
      handleList(opts);
      return { abort() {} };
    }
    // 恢复链路不得触及其他写接口（确认、库存、单条撤回/替换等）。
    replyError(opts, 500, 'UNEXPECTED_TEST_REQUEST', `unexpected ${method} ${url}`);
    return { abort() {} };
  }

  return { state, handleRequest };
}

function otherRevoke(state, itemId, actor) {
  state.items = state.items.map((item) =>
    item.id === itemId
      ? Object.assign({}, item, {
          status: 'revoked',
          revokeReason: null,
          endedBy: actor,
          endedAt: OTHER_TIME,
        })
      : item,
  );
  state.version += 1;
  state.events.push({
    action: 'item.revoked',
    actor,
    at: OTHER_TIME,
    detail: { itemId, version: state.version },
  });
}

function otherReplace(state, itemId, actor) {
  const replacement = makeItem(REPLACEMENT_ID, {
    clientKey: 'client-other-replacement',
    replacesItemId: itemId,
    barcode: 'OTHER-NEW',
    entryMethod: 'manual',
    batchId: null,
    batchNo: null,
    grade: null,
    unitWeightGrams: 25000,
    pieceCount: 1,
    weightGrams: 25000,
    recordedBy: actor,
    recordedAt: OTHER_TIME,
  });
  state.items = state.items
    .map((item) =>
      item.id === itemId
        ? Object.assign({}, item, {
            status: 'replaced',
            replacedByItemId: replacement.id,
            revokeReason: '换包',
            endedBy: actor,
            endedAt: OTHER_TIME,
          })
        : item,
    )
    .concat([replacement]);
  state.version += 1;
  state.events.push({
    action: 'item.replaced',
    actor,
    at: OTHER_TIME,
    detail: { itemId, replacedByItemId: replacement.id, version: state.version },
  });
}

function setup(server, username = 'operator1') {
  const storage = {
    [STORAGE_KEYS.token]: `token-${username}`,
    [STORAGE_KEYS.sessionMeta]: { username, role: 'operator', channel: 'miniapp' },
  };
  const env = installWx({
    storage,
    envVersion: 'develop',
    onRequest: (opts) => server.handleRequest(opts),
  });
  const mods = freshModules();
  return { env, mods };
}

function switchAccount(env, username) {
  env.store.set(STORAGE_KEYS.token, `token-${username}`);
  env.store.set(STORAGE_KEYS.sessionMeta, { username, role: 'operator', channel: 'miniapp' });
}

function pendingCore(action) {
  return clone({
    type: action.type,
    orderId: action.orderId,
    sessionId: action.sessionId,
    clientKey: action.clientKey,
    idempotencyKey: action.idempotencyKey,
    version: action.version,
    operations: action.operations,
    body: action.body,
    expectedTripId: action.expectedTripId,
    expectedTripVehicleNo: action.expectedTripVehicleNo,
    actorUsername: action.actorUsername,
    createdAt: action.createdAt,
  });
}

/** 制造“原 save 结果未知”的 pending：真实走 workClient.saveWorkList，保留原 key/body/version/guard。 */
async function createUnknownSave(server, mods, mode = 'timeout') {
  server.state.saveFailMode = mode;
  const expectedCode = mode === '500' ? 'INTERNAL_ERROR' : mode === 'network' ? 'NETWORK_ERROR' : 'TIMEOUT';
  await assert.rejects(
    mods.workClient.saveWorkList(ORDER_ID, SESSION_ID, makeOperations(), 0, GUARD),
    (error) => {
      assert.equal(error.outcomeUnknown, true);
      assert.equal(error.code, expectedCode);
      return true;
    },
  );
  const held = mods.pending.getPendingAction();
  assert.ok(held, '结果未知后必须保留原待确认记录');
  assert.equal(held.type, 'saveWorkList');
  assert.equal(held.actorUsername, 'operator1');
  return held;
}

async function runEntry(mods, entry) {
  if (entry === 'verify') return mods.workClient.recoverPendingAction();
  if (entry === 'retry') return mods.workClient.retryPendingAction();
  throw new Error(`unknown entry ${entry}`);
}

function recoveryRequests(server, requestBaseline) {
  return server.state.requests.slice(requestBaseline);
}

function recoverySaveRequests(server, saveBaseline) {
  return server.state.saveRequests.slice(saveBaseline);
}

/** 核对恢复请求：只发往原 save，key/body(version+operations+guard) 与原 pending 完全一致，且先 POST 无前置 GET。 */
function assertOriginalReplayRequests(server, baseline, snapshot, expectListRefresh) {
  const requests = recoveryRequests(server, baseline.requestCount);
  const saves = recoverySaveRequests(server, baseline.saveCount);
  assert.equal(saves.length, 1, '恢复入口只重放一次原 save，不新造请求');
  assert.equal(saves[0].key, snapshot.idempotencyKey, '必须使用原 Idempotency-Key');
  assert.deepEqual(saves[0].data, snapshot.body, '必须原样重放原 body（version+operations+guard）');
  assert.equal(saves[0].data.version, snapshot.version);
  assert.deepEqual(saves[0].data.operations, snapshot.operations);
  assert.equal(saves[0].data.expectedTripId, snapshot.expectedTripId);
  assert.equal(saves[0].data.expectedTripVehicleNo, snapshot.expectedTripVehicleNo);
  assert.equal(requests[0].method, 'POST', '第一条恢复请求必须是原 key 重放 save，不得先 GET 快照');
  assert.match(requests[0].url, new RegExp(`/outbound/${ORDER_ID}/work-sessions/${SESSION_ID}/save$`));
  assert.equal(requests[0].header['Idempotency-Key'], snapshot.idempotencyKey);
  assert.deepEqual(requests[0].data, snapshot.body);
  if (expectListRefresh) {
    assert.equal(requests.length, 2, '权威成功后仅追加一次展示刷新 GET');
    assert.equal(requests[1].method, 'GET');
    assert.match(requests[1].url, new RegExp(`/outbound/${ORDER_ID}/work-list\\?sessionId=${SESSION_ID}$`));
  } else {
    assert.equal(requests.length, 1, '未成功时不得用 GET 快照推断结果');
  }
  server.state.requests.forEach((request) => {
    assert.match(request.url, /\/work-list|\/save$/, `恢复链路不得触及其他接口: ${request.method} ${request.url}`);
  });
  assert.deepEqual(server.state.inventoryWrites, [], '恢复链路零库存写入');
  assert.deepEqual(server.state.inventoryLedger, [], '恢复链路零库存流水变化');
}

test('F-R6-02 verify/retry：原保存已执行但响应丢失 → 原 key 重放 200 即权威成功，清原 pending；快照后续变化不误判', async () => {
  for (const entry of ['verify', 'retry']) {
    const server = createAuthority();
    const { mods } = setup(server);
    const held = await createUnknownSave(server, mods, 'apply_then_timeout');
    const snapshot = pendingCore(held);
    assert.equal(server.state.version, 1, '原请求已真实提交一次');
    assert.equal(server.state.events.filter((event) => event.action === 'list.saved').length, 1);
    assert.equal(server.state.items.find((item) => item.id === ITEM_A).status, 'revoked');
    assert.equal(server.state.items.find((item) => item.id === ITEM_A).endedBy, 'operator1');
    assert.equal(server.state.items.find((item) => item.id === ITEM_B).endedBy, 'operator1');
    assert.ok(held.body.expectedTripId === 'trip-1');

    server.state.saveFailMode = null;
    const baseline = { requestCount: server.state.requests.length, saveCount: server.state.saveRequests.length };
    // 原保存成功后、展示刷新前，其他操作者又改了清单（新增项 + 版本再 +1）：不得反过来误判原保存失败/冲突。
    server.state.beforeListGet = (state) => {
      state.items = state.items.concat([
        makeItem('33333333-3333-4333-8333-333333333333', {
          clientKey: 'client-other-added',
          barcode: 'OTHER-ADD',
          entryMethod: 'manual',
          recordedBy: 'operator2',
          recordedAt: OTHER_TIME,
        }),
      ]);
      state.version += 1;
      state.events.push({ action: 'item.added', actor: 'operator2', at: OTHER_TIME, detail: { version: state.version } });
    };

    const result = await runEntry(mods, entry);
    assert.equal(result.state, 'applied', `${entry}: 权威成功`);
    assert.equal(result.saved, true);
    assert.equal(result.outcome, 'applied');
    assert.equal(result.replayed, true);
    assert.equal(result.action.idempotencyKey, snapshot.idempotencyKey);
    assert.equal(result.list.items.length, 3, '刷新到的只是最新展示快照（含后续他人新增项）');
    assert.equal(result.refreshFailed, false);
    assert.equal(mods.pending.getPendingAction(), null, '只清原账号/原 key 的该条 pending');
    assertOriginalReplayRequests(server, baseline, snapshot, true);
    assert.equal(server.state.version, 2, '原 key 重放命中不重复应用（仅后续他人新增再 +1）');
    const savedEvents = server.state.events.filter((event) => event.action === 'list.saved');
    assert.equal(savedEvents.length, 1, '同键重放只真正生效一次');
    assert.equal(savedEvents[0].actor, 'operator1', '保留原操作人');
    assert.equal(savedEvents[0].at, SAVE_TIME, '保留原保存时间');
    assert.equal(server.state.items.find((item) => item.id === ITEM_B).endedBy, 'operator1');
    assert.equal(server.state.items.find((item) => item.id === ITEM_B).endedAt, SAVE_TIME);
    const message = mods.messages.describeRecoveryResult(result);
    assert.equal(message.tone, 'success');
    assert.equal(message.title, '数量调整已保存');
    assert.match(message.message, /原保存已生效/);
    assert.match(message.message, /已保存/);
    assert.doesNotMatch(message.message, /未执行|他人已处理|冲突/);
  }
});

test('F-R6-02 verify/retry：原保存已执行但响应丢失且成功后的展示刷新失败 → 仍是权威成功、清 pending、保留原结果清单', async () => {
  for (const entry of ['verify', 'retry']) {
    const server = createAuthority();
    const { mods } = setup(server);
    const held = await createUnknownSave(server, mods, 'apply_then_timeout');
    const snapshot = pendingCore(held);
    server.state.saveFailMode = null;
    server.state.listFailMode = '500';
    const baseline = { requestCount: server.state.requests.length, saveCount: server.state.saveRequests.length };
    const result = await runEntry(mods, entry);
    assert.equal(result.state, 'applied');
    assert.equal(result.saved, true);
    assert.equal(result.replayed, true);
    assert.equal(result.refreshFailed, true, '刷新失败只标记展示刷新失败');
    assert.ok(result.list && Array.isArray(result.list.items), '回退到原保存结果清单（仍可展示）');
    assert.equal(mods.pending.getPendingAction(), null);
    assertOriginalReplayRequests(server, baseline, snapshot, true);
    assert.equal(server.state.version, 1);
    const message = mods.messages.describeRecoveryResult(result);
    assert.equal(message.tone, 'success');
    assert.equal(message.title, '数量调整已保存');
    assert.match(message.message, /原保存已生效/);
  }
});

const VERSION_SCENARIOS = [
  {
    key: 'partial_revoke',
    title: '未执行后他人部分撤回',
    apply(state) {
      otherRevoke(state, ITEM_A, 'operator2');
    },
    verifyState(state) {
      assert.equal(state.items.find((item) => item.id === ITEM_A).status, 'revoked');
      assert.equal(state.items.find((item) => item.id === ITEM_A).endedBy, 'operator2');
      assert.equal(state.items.find((item) => item.id === ITEM_A).endedAt, OTHER_TIME);
      assert.equal(state.items.find((item) => item.id === ITEM_B).status, 'active', '他人只撤回了一个目标，另一目标仍有效');
      assert.equal(state.items.find((item) => item.id === ITEM_B).endedBy, null);
    },
  },
  {
    key: 'all_revoke',
    title: '未执行后他人全部撤回',
    apply(state) {
      otherRevoke(state, ITEM_A, 'operator2');
      otherRevoke(state, ITEM_B, 'operator3');
    },
    verifyState(state) {
      const first = state.items.find((item) => item.id === ITEM_A);
      const second = state.items.find((item) => item.id === ITEM_B);
      assert.equal(first.status, 'revoked');
      assert.equal(first.endedBy, 'operator2');
      assert.equal(second.status, 'revoked');
      assert.equal(second.endedBy, 'operator3', '保留各自原操作人，不冒充原保存成功');
    },
  },
  {
    key: 'other_replace_target',
    title: '未执行后他人替换目标',
    apply(state) {
      otherReplace(state, ITEM_A, 'operator2');
    },
    verifyState(state) {
      const target = state.items.find((item) => item.id === ITEM_A);
      assert.equal(target.status, 'replaced');
      assert.equal(target.replacedByItemId, REPLACEMENT_ID);
      assert.equal(target.endedBy, 'operator2');
      assert.equal(target.endedAt, OTHER_TIME);
      const replacement = state.items.find((item) => item.id === REPLACEMENT_ID);
      assert.ok(replacement, '他人替换链保持');
      assert.equal(replacement.recordedBy, 'operator2');
      assert.equal(replacement.replacesItemId, ITEM_A);
      assert.equal(state.items.find((item) => item.id === ITEM_B).status, 'active');
    },
  },
  {
    key: 'explicit_version_reject',
    title: '明确版本拒绝（他人无关调整已提升版本，目标仍在）',
    apply(state) {
      state.version += 1;
      state.events.push({
        action: 'list.saved',
        actor: 'operator2',
        at: OTHER_TIME,
        detail: { version: state.version, operations: 1, applied: 1 },
      });
    },
    verifyState(state) {
      assert.equal(state.version, 1);
      assert.equal(state.items.find((item) => item.id === ITEM_A).status, 'active');
      assert.equal(state.items.find((item) => item.id === ITEM_B).status, 'active');
    },
  },
];

for (const scenario of VERSION_SCENARIOS) {
  for (const entry of ['verify', 'retry']) {
    test(`F-R6-02 ${entry}：${scenario.title} → 重放收到 409 WORK_LIST_CONFLICT → 原保存未执行(VERSION_CONFLICT)，不报成功/已保存`, async () => {
      const server = createAuthority();
      const { mods } = setup(server);
      const held = await createUnknownSave(server, mods, 'timeout');
      const snapshot = pendingCore(held);
      assert.equal(server.state.version, 0, '原请求未执行');
      assert.equal(server.state.events.length, 0);
      server.state.saveFailMode = null;
      scenario.apply(server.state);
      const expected = snapshotState(server.state);
      const baseline = { requestCount: server.state.requests.length, saveCount: server.state.saveRequests.length };

      const result = await runEntry(mods, entry);
      assert.equal(result.state, 'rejected');
      assert.equal(result.reason, 'VERSION_CONFLICT');
      assert.equal(result.code, 'WORK_LIST_CONFLICT');
      assert.equal(result.status, 409);
      assert.notEqual(result.saved, true);
      assert.notEqual(result.outcome, 'applied');
      assert.equal(mods.pending.getPendingAction(), null, '原账号/原 key 的明确版本拒绝可按权威拒绝清该条 pending');
      assertOriginalReplayRequests(server, baseline, snapshot, false);
      assert.deepEqual(snapshotState(server.state), expected, '原保存未执行：不改目标/版本/历史/库存流水');
      assert.equal(server.state.events.some((event) => event.actor === 'operator1'), false, '不得出现原保存的成功/落库痕迹');
      scenario.verifyState(server.state);

      const message = mods.messages.describeRecoveryResult(result);
      assert.equal(message.tone, 'danger');
      assert.equal(message.title, '原保存未执行');
      assert.match(message.message, /原保存未执行/);
      assert.match(message.message, /本趟记录或目标已被其他操作更新/);
      assert.match(message.message, /请刷新核对后重新调整/);
      assert.doesNotMatch(message.message, /已保存|保存成功|他人已处理/);
    });
  }
}

test('F-R6-02 verify/retry：原趟变化 WORK_TRIP_CHANGED+idempotencyChecked → needs_confirmation 保留 pending/证据；统一确认才解除，取消全保留', async () => {
  for (const entry of ['verify', 'retry']) {
    const server = createAuthority();
    const { env, mods } = setup(server);
    const held = await createUnknownSave(server, mods, 'timeout');
    const snapshot = pendingCore(held);
    server.state.saveFailMode = null;
    server.state.activeTrip = { id: 'trip-2', tripNo: 2, vehicleNo: '沪B99999' };
    server.state.sessionStatus = 'closed';
    const expected = snapshotState(server.state);
    const baseline = { requestCount: server.state.requests.length, saveCount: server.state.saveRequests.length };

    const result = await runEntry(mods, entry);
    assert.equal(result.state, 'needs_confirmation');
    assert.equal(result.keepPending, true);
    assert.equal(result.saved, undefined);
    assert.equal(result.outcome, undefined);
    assertOriginalReplayRequests(server, baseline, snapshot, false);
    let pendingNow = mods.pending.getPendingAction();
    assert.ok(pendingNow, '证据已写 pending，不得自动解除');
    assert.deepEqual(pendingCore(pendingNow), snapshot, '原账号/原 key/原正文/version/guard/时间全部不变');
    assert.ok(pendingNow.tripGuardEvidence);
    assert.equal(pendingNow.tripGuardEvidence.errorCode, 'WORK_TRIP_CHANGED');
    assert.equal(pendingNow.tripGuardEvidence.status, 409);
    assert.equal(pendingNow.tripGuardEvidence.idempotencyChecked, true);
    assert.equal(pendingNow.tripGuardEvidence.idempotencyKey, snapshot.idempotencyKey);
    assert.equal(pendingNow.tripGuardEvidence.actionType, 'saveWorkList');
    assert.equal(pendingNow.tripGuardEvidence.expectedTripId, 'trip-1');
    assert.equal(pendingNow.tripGuardEvidence.expectedTripVehicleNo, '沪A12345');
    assert.equal(typeof pendingNow.tripGuardEvidence.recordedAt, 'string');
    assert.equal(mods.workClient.hasValidTripGuardEvidence(pendingNow), true);
    assert.equal(mods.workClient.inspectPendingRelease(pendingNow).ok, true);
    const recordedAt = pendingNow.tripGuardEvidence.recordedAt;
    assert.deepEqual(snapshotState(server.state), expected, '原趟变化未执行：不得改挂新趟或改数据');

    // 统一二次确认：取消 → 全部保留，不清理证据，不发任何网络请求。
    const requestCountBeforeRelease = server.state.requests.length;
    let flow = mods.pendingRelease.releasePendingConfirmed();
    let modal = env.calls.filter((call) => call.kind === 'modal').pop();
    assert.ok(modal, '必须经统一二次确认弹窗');
    assert.match(modal.opts.content, /原趟已变化/);
    modal.opts.success({ confirm: false });
    const cancelled = await flow;
    assert.equal(cancelled.cancelled, true);
    assert.equal(cancelled.released, false);
    assert.equal(cancelled.state, 'cancelled');
    pendingNow = mods.pending.getPendingAction();
    assert.ok(pendingNow, '取消后 pending 保留');
    assert.deepEqual(pendingCore(pendingNow), snapshot);
    assert.equal(pendingNow.tripGuardEvidence.recordedAt, recordedAt, '取消不改证据/时间');
    assert.equal(server.state.requests.length, requestCountBeforeRelease, '取消不发请求');

    // 统一二次确认：确认 → 才解除本机该条 pending；服务端业务数据仍未执行、不变。
    flow = mods.pendingRelease.releasePendingConfirmed();
    modal = env.calls.filter((call) => call.kind === 'modal').pop();
    modal.opts.success({ confirm: true });
    const released = await flow;
    assert.equal(released.released, true);
    assert.equal(released.state, 'released');
    assert.equal(released.action.idempotencyKey, snapshot.idempotencyKey);
    assert.equal(released.evidence.idempotencyKey, snapshot.idempotencyKey);
    assert.equal(mods.pending.getPendingAction(), null);
    assert.equal(server.state.requests.length, requestCountBeforeRelease, '解除只清本机该条，不发写请求');
    assert.deepEqual(snapshotState(server.state), expected, '解除不等于执行原保存，业务数据零变化');
    const message = mods.messages.describeRecoveryResult(result);
    assert.equal(message.tone, 'warning');
    assert.match(message.message, /原趟发生变化/);
    assert.match(message.message, /未执行/);
  }
});

test('F-R6-02 统一重新确认 reconcilePendingForReconfirm：save 原趟变化先原 key 取证；取消保留；确认才解除', async () => {
  const server = createAuthority();
  const { env, mods } = setup(server);
  const held = await createUnknownSave(server, mods, 'timeout');
  const snapshot = pendingCore(held);
  server.state.saveFailMode = null;
  server.state.activeTrip = { id: 'trip-2', tripNo: 2, vehicleNo: '沪A12345' }; // 同车换趟也必须阻止
  server.state.sessionStatus = 'closed';
  const expected = snapshotState(server.state);
  const baseline = { requestCount: server.state.requests.length, saveCount: server.state.saveRequests.length };

  let flow = mods.pendingRelease.reconcilePendingForReconfirm();
  await new Promise((resolve) => setImmediate(resolve));
  let modal = env.calls.filter((call) => call.kind === 'modal').pop();
  assert.ok(modal, '取得原趟明确未执行证据后进入统一二次确认');
  modal.opts.success({ confirm: false });
  const cancelled = await flow;
  assert.equal(cancelled.cancelled, true);
  assert.equal(cancelled.cleared, false);
  let pendingNow = mods.pending.getPendingAction();
  assert.ok(pendingNow, '取消后仍保留原 pending 与证据');
  assert.deepEqual(pendingCore(pendingNow), snapshot);
  assert.equal(pendingNow.tripGuardEvidence.idempotencyChecked, true);
  assert.equal(pendingNow.tripGuardEvidence.expectedTripId, 'trip-1');
  assertOriginalReplayRequests(server, baseline, snapshot, false);
  const recordedAt = pendingNow.tripGuardEvidence.recordedAt;

  // 再次统一重新确认并确认解除：仍以原 key/原正文重放取证（证据时间保持稳定），确认后才清。
  flow = mods.pendingRelease.reconcilePendingForReconfirm();
  await new Promise((resolve) => setImmediate(resolve));
  modal = env.calls.filter((call) => call.kind === 'modal').pop();
  modal.opts.success({ confirm: true });
  const cleared = await flow;
  assert.equal(cleared.cleared, true);
  assert.equal(cleared.releaseResult.released, true);
  assert.equal(mods.pending.getPendingAction(), null);
  const saves = recoverySaveRequests(server, baseline.saveCount);
  assert.equal(saves.length, 2, '两次核对均以原 key 重放原 save（不换 key/不改成 GET 推断）');
  saves.forEach((save) => {
    assert.equal(save.key, snapshot.idempotencyKey);
    assert.deepEqual(save.data, snapshot.body);
  });
  const recovery = recoveryRequests(server, baseline.requestCount);
  assert.equal(recovery.length, 2, '每次核对先原 key 重放 save，未成功/未解除前不发 GET');
  recovery.forEach((request, index) => {
    assert.equal(request.method, 'POST', `request #${index + 1} 必须是 replay save`);
    assert.equal(request.header['Idempotency-Key'], snapshot.idempotencyKey);
    assert.deepEqual(request.data, snapshot.body);
  });
  assert.deepEqual(snapshotState(server.state), expected, '取消/确认/解除均不改业务数据');
  // 原证据对象在第二次核对后仍保持稳定时间（可再次确认）。
  assert.equal(typeof recordedAt, 'string');
});

test('F-R6-02 verify/retry：同键异正文 409 IDEMPOTENCY_CONFLICT → 保留原 pending/key/正文，conflict 不解除', async () => {
  for (const entry of ['verify', 'retry']) {
    const server = createAuthority();
    const { mods } = setup(server);
    const held = await createUnknownSave(server, mods, 'timeout');
    const snapshot = pendingCore(held);
    server.state.saveFailMode = null;
    // 服务端该键已用于另一份正文：replay-first 先命中键、正文不同 → 409 IDEMPOTENCY_CONFLICT。
    const otherPayload = JSON.stringify({
      version: 0,
      operations: [{ type: 'remove', itemId: ITEM_A, reason: '其他内容' }],
      expectedTripId: 'trip-1',
      expectedTripVehicleNo: '沪A12345',
    });
    assert.notEqual(otherPayload, JSON.stringify(snapshot.body));
    server.state.commands.set(snapshot.idempotencyKey, {
      payload: otherPayload,
      response: okResponse({ outcome: 'applied', list: makeList(server.state) }),
    });
    const expected = snapshotState(server.state);
    const baseline = { requestCount: server.state.requests.length, saveCount: server.state.saveRequests.length };

    const result = await runEntry(mods, entry);
    assert.equal(result.state, 'conflict');
    assert.equal(result.code, 'IDEMPOTENCY_CONFLICT');
    assert.equal(result.keepPending, true);
    assert.notEqual(result.saved, true);
    assert.equal(result.reason, undefined);
    const pendingNow = mods.pending.getPendingAction();
    assert.ok(pendingNow, '同键异正文必须保留原 pending');
    assert.deepEqual(pendingCore(pendingNow), snapshot, '不清理、不换 key、不覆盖原正文');
    assert.equal(pendingNow.tripGuardEvidence, undefined, '不得把同键异正文当原趟证据');
    assert.equal(mods.workClient.hasValidTripGuardEvidence(pendingNow), false);
    assert.equal(mods.workClient.inspectPendingRelease(pendingNow).ok, false);
    await assert.rejects(
      mods.workClient.resolveTripChangedPending(),
      (error) => error.code === 'TRIP_CHANGE_RELEASE_UNSAFE',
    );
    assertOriginalReplayRequests(server, baseline, snapshot, false);
    assert.deepEqual(snapshotState(server.state), expected, '冲突零变更：不改数据/历史/版本/库存流水');
    const message = mods.messages.describeRecoveryResult(result);
    assert.equal(message.tone, 'danger');
    assert.equal(message.title, '记录内容或目标状态冲突');
    assert.match(message.message, /不一致/);
    assert.match(message.message, /未解除/);
    assert.doesNotMatch(message.message, /已保存|原保存已生效/);
  }
});

const PERSISTENT_FAILURES = [
  { mode: 'timeout', code: 'TIMEOUT', title: '请求超时' },
  { mode: 'network', code: 'NETWORK_ERROR', title: '网络连接失败' },
  { mode: '500', code: 'INTERNAL_ERROR', title: '服务暂时不可用' },
];

for (const failure of PERSISTENT_FAILURES) {
  for (const entry of ['verify', 'retry']) {
    test(`F-R6-02 ${entry}：持续 ${failure.mode} → unconfirmed/outcomeUnknown 保留原 pending（key/body/version/guard）且不产生解除证据`, async () => {
      const server = createAuthority();
      const { mods } = setup(server);
      const held = await createUnknownSave(server, mods, failure.mode);
      const snapshot = pendingCore(held);
      assert.equal(server.state.version, 0, '原请求未执行');
      const expected = snapshotState(server.state);
      const baseline = { requestCount: server.state.requests.length, saveCount: server.state.saveRequests.length };

      // 不重置 saveFailMode：再次核对/重试仍然超时/断网/500。
      const result = await runEntry(mods, entry);
      assert.equal(result.state, 'unconfirmed');
      assert.equal(result.outcomeUnknown, true);
      assert.equal(result.keepPending, true);
      assert.equal(result.code, failure.code);
      assert.notEqual(result.saved, true);
      assert.equal(result.reason, undefined);
      const pendingNow = mods.pending.getPendingAction();
      assert.ok(pendingNow, '持续未知必须保留原 pending');
      assert.deepEqual(pendingNow, held, 'pending 整体不得变化（同 key/正文/version/guard/时间，无解除证据）');
      assert.equal(pendingNow.tripGuardEvidence, undefined);
      assert.equal(mods.workClient.hasValidTripGuardEvidence(pendingNow), false);
      assert.equal(mods.workClient.inspectPendingRelease(pendingNow).ok, false);
      await assert.rejects(
        mods.workClient.resolveTripChangedPending(),
        (error) => error.code === 'TRIP_CHANGE_RELEASE_UNSAFE',
      );
      assertOriginalReplayRequests(server, baseline, snapshot, false);
      assert.deepEqual(snapshotState(server.state), expected, '持续未知零变更：不改数据/历史/版本/库存流水');
      const message = mods.messages.describeRecoveryResult(result);
      assert.equal(message.tone, 'warning');
      assert.doesNotMatch(message.title + message.message, /已保存|保存成功|原保存已生效/);
      assert.match(message.message, /稍后再次核对|保留当前待确认提示/);
    });
  }
}

test('F-R6-02 verify/retry：其他明确 4xx（如 PLAN_CLOSED）按既有 rejected 路径，原账号原 key 清理该条 pending', async () => {
  for (const entry of ['verify', 'retry']) {
    const server = createAuthority();
    const { mods } = setup(server);
    const held = await createUnknownSave(server, mods, 'timeout');
    const snapshot = pendingCore(held);
    server.state.saveFailMode = null;
    server.state.saveReject = {
      status: 409,
      code: 'PLAN_CLOSED',
      message: '该出库单已发货或已关闭，作业清单只读',
    };
    const expected = snapshotState(server.state);
    const baseline = { requestCount: server.state.requests.length, saveCount: server.state.saveRequests.length };

    const result = await runEntry(mods, entry);
    assert.equal(result.state, 'rejected');
    assert.equal(result.reason, undefined, '仅版本冲突标记 VERSION_CONFLICT');
    assert.equal(result.code, 'PLAN_CLOSED');
    assert.equal(result.status, 409);
    assert.notEqual(result.saved, true);
    assert.equal(mods.pending.getPendingAction(), null, '其他明确 4xx 按既有 rejected 清理该条 pending');
    assertOriginalReplayRequests(server, baseline, snapshot, false);
    assert.deepEqual(snapshotState(server.state), expected, '拒绝零变更');
    const message = mods.messages.describeRecoveryResult(result);
    assert.equal(message.tone, 'danger');
    assert.equal(message.title, '上一笔操作未通过');
    assert.match(message.message, /该出库单已发货或已关闭，本趟记录只读/);
    assert.doesNotMatch(message.message, /已保存|原保存已生效/);
  }
});

test('F-R6-02 原账号保护：其他账号不能 verify/retry save 待确认记录，不发请求、不改原 pending；切回原账号才按原 key 恢复', async () => {
  const server = createAuthority();
  const { env, mods } = setup(server);
  const held = await createUnknownSave(server, mods, 'apply_then_timeout');
  const snapshot = pendingCore(held);
  server.state.saveFailMode = null;
  const requestBaseline = server.state.requests.length;
  const saveBaseline = server.state.saveRequests.length;
  switchAccount(env, 'operator2');
  await assert.rejects(mods.workClient.verifyPendingAction(), (error) => error.code === 'PENDING_ACTOR_MISMATCH');
  await assert.rejects(mods.workClient.retryPendingAction(), (error) => error.code === 'PENDING_ACTOR_MISMATCH');
  assert.equal(server.state.requests.length, requestBaseline, '其他账号不得发起任何核对/重放请求');
  assert.deepEqual(pendingCore(mods.pending.getPendingAction()), snapshot);
  assert.equal(mods.workClient.inspectPendingRelease(mods.pending.getPendingAction()).code, 'PENDING_ACTOR_MISMATCH');

  switchAccount(env, 'operator1');
  const result = await mods.workClient.retryPendingAction();
  assert.equal(result.state, 'applied');
  assert.equal(result.saved, true);
  assert.equal(mods.pending.getPendingAction(), null);
  const saves = recoverySaveRequests(server, saveBaseline);
  assert.equal(saves.length, 1);
  assert.equal(saves[0].key, snapshot.idempotencyKey);
  assert.deepEqual(saves[0].data, snapshot.body);
  assert.equal(server.state.version, 1);
  assert.equal(server.state.items.find((item) => item.id === ITEM_A).endedBy, 'operator1');
});
