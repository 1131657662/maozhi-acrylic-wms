const api = require('./api');
const { createAppError, errorText, isOutcomeUnknown } = require('./errors');
const { newUuid } = require('./uuid');
const pendingStore = require('./pending-action');
const { getPendingAction, savePendingAction } = pendingStore;
const { getSessionMeta } = require('./session');
const recovery = require('./work-recovery');

const PENDING_MESSAGE = '有一笔结果未确认的作业，请先到本趟复核核对或重试原请求';

function currentActor() {
  const meta = getSessionMeta();
  return meta && typeof meta.username === 'string' ? meta.username : '';
}

function actorMismatch(action) {
  const actor = currentActor();
  if (!action || !action.actorUsername) return false;
  return action.actorUsername !== actor;
}

function assertPendingActor(action) {
  if (actorMismatch(action)) {
    throw createAppError(
      'PENDING_ACTOR_MISMATCH',
      '有一笔待确认作业属于其他账号，请使用原账号登录核对；当前账号不会重试或清除该请求',
      { pendingAction: action },
    );
  }
}

function assertNoPending() {
  const pending = getPendingAction();
  if (pending) throw createAppError('PENDING_ACTION_EXISTS', PENDING_MESSAGE, { pendingAction: pending });
}

function resolvePending(action) {
  const current = getPendingAction();
  if (!current || !action || current.idempotencyKey !== action.idempotencyKey) return false;
  if (actorMismatch(action)) return false;
  return pendingStore.clearPendingAction(currentActor());
}

function keepOrThrowUnknown(error, action) {
  if (isOutcomeUnknown(error)) {
    const marked = createAppError(
      error.code || 'UNCONFIRMED_RESULT',
      error.message || '结果未确认，请核对作业清单后重试原请求',
      Object.assign({}, error, {
        outcomeUnknown: true,
        pendingAction: action,
        status: error.status,
        traceId: error.traceId,
      }),
    );
    throw marked;
  }
  if (error && error.keepPending) throw Object.assign(error, { pendingAction: action });
  resolvePending(action);
  throw error;
}

function normalizeGuard(source) {
  if (!source) return null;
  const tripId = source.expectedTripId || source.tripId || null;
  if (!tripId) return null;
  const rawVehicle =
    source.expectedTripVehicleNo !== undefined ? source.expectedTripVehicleNo : source.tripVehicleNo;
  return {
    expectedTripId: tripId,
    expectedTripVehicleNo: rawVehicle === null || rawVehicle === undefined ? '' : String(rawVehicle),
  };
}

function isTripChangedError(error) {
  if (!error) return false;
  if (error.code === 'WORK_TRIP_CHANGED') return true;
  if (error.status !== 409 || !error.details || typeof error.details !== 'object') return false;
  return (
    Object.prototype.hasOwnProperty.call(error.details, 'activeTrip') ||
    Object.prototype.hasOwnProperty.call(error.details, 'latestSession')
  );
}

/**
 * 写请求失败统一处理：
 * - 409 WORK_TRIP_CHANGED：保留原 pending（原 session/body/key/guard），标记 tripChanged，交页面刷新上下文提示重新确认；
 * - 结果未知：保留原 pending 并原样抛出；
 * - 其他明确 4xx：原账号才可清理本次 pending。
 */
function rethrowWriteError(error, action) {
  if (error && error.keepPending) throw Object.assign(error, { pendingAction: action, keepPending: true });
  if (isTripChangedError(error)) {
    throw Object.assign(error, { keepPending: true, tripChanged: true, pendingAction: action });
  }
  if (error && error.outcomeUnknown) throw Object.assign(error, { pendingAction: action });
  keepOrThrowUnknown(error, action);
}

function hidePendingAction() {
  const action = getPendingAction();
  if (!action) return null;
  assertPendingActor(action);
  return pendingStore.hidePendingAction(currentActor());
}

function reopenPendingAction() {
  const action = getPendingAction();
  if (!action) return null;
  assertPendingActor(action);
  return pendingStore.reopenPendingAction(currentActor());
}

async function refreshList(orderId, sessionId, fallbackList) {
  try {
    const list = await api.getWorkList(orderId, sessionId || undefined);
    if (list && Array.isArray(list.items)) return { list, refreshFailed: false };
  } catch (error) {
    // 写请求已返回成功/已有快照时，刷新失败不改变已收到的事实，后续进入页面会再刷新。
  }
  if (fallbackList && Array.isArray(fallbackList.items)) return { list: fallbackList, refreshFailed: true };
  return { list: null, refreshFailed: true };
}

function makeUnknownResultError(action) {
  return createAppError('RESULT_UNCONFIRMED', '服务端已响应但清单暂未确认该记录，请核对后重试原请求', {
    outcomeUnknown: true,
    keepPending: true,
    pendingAction: action,
  });
}

function conflictError(action, item) {
  return createAppError(
    'CLIENT_KEY_CONFLICT',
    '该记录标识已用于不同的作业内容，请刷新核对后再提交',
    { keepPending: true, pendingConflict: true, pendingAction: action, item: item || null },
  );
}

async function finalizeAdd(action, result) {
  if (!result || !result.list || !Array.isArray(result.list.items)) throw makeUnknownResultError(action);
  const refreshed = await refreshList(action.orderId, action.sessionId, result.list);
  const list = refreshed.list;
  if (!list) throw makeUnknownResultError(action);
  const check = recovery.classifyRecoveredItem(action, list);
  if (check.state === 'received' || check.state === 'history') {
    resolvePending(action);
    return {
      state: check.state,
      item: check.item,
      list,
      outcome: result.outcome,
      pendingReview: Boolean(check.pendingReview),
      refreshFailed: refreshed.refreshFailed,
    };
  }
  if (check.state === 'conflict') throw conflictError(action, check.item);
  throw makeUnknownResultError(action);
}

async function finalizeRevoke(action, result) {
  if (!result || !result.list || !Array.isArray(result.list.items)) throw makeUnknownResultError(action);
  const refreshed = await refreshList(action.orderId, action.sessionId, result.list);
  const list = refreshed.list;
  const check = recovery.verifyActionFromList(action, list);
  if (check.state === 'resolved') {
    resolvePending(action);
    return { state: 'resolved', item: check.item, list, refreshFailed: refreshed.refreshFailed };
  }
  if (check.state === 'conflict') {
    return { state: 'conflict', item: check.item, list, message: check.message, keepPending: true };
  }
  return { state: 'unconfirmed', list, keepPending: true };
}

async function finalizeReplace(action, result) {
  if (!result || !result.list || !Array.isArray(result.list.items)) throw makeUnknownResultError(action);
  const refreshed = await refreshList(action.orderId, action.sessionId, result.list);
  const list = refreshed.list;
  const check = recovery.verifyActionFromList(action, list);
  if (check.state === 'applied') {
    resolvePending(action);
    return {
      state: 'applied',
      item: check.item,
      oldItem: check.oldItem,
      list,
      refreshFailed: refreshed.refreshFailed,
    };
  }
  if (check.state === 'conflict') {
    return { state: 'conflict', item: check.item, oldItem: check.oldItem, list, message: check.message };
  }
  return { state: 'unconfirmed', list, keepPending: true };
}

async function ensureSession(orderId, frozen) {
  const existing = getPendingAction();
  if (existing) {
    assertPendingActor(existing);
    if (existing.type === 'createSession' && existing.orderId === orderId) return retryCreateSession(existing);
    throw createAppError('PENDING_ACTION_EXISTS', PENDING_MESSAGE, { pendingAction: existing });
  }
  const key = newUuid();
  const guard = normalizeGuard(frozen);
  const action = {
    type: 'createSession',
    orderId,
    sessionId: null,
    body: guard || {},
    ...(guard || {}),
    idempotencyKey: key,
    actorUsername: currentActor(),
    createdAt: new Date().toISOString(),
  };
  savePendingAction(action);
  try {
    const result = await api.createWorkSession(orderId, key, guard || {});
    const sessionId = result && result.list && result.list.session && result.list.session.id;
    if (!sessionId) throw createAppError('RESULT_UNCONFIRMED', '创建作业次响应异常，结果未确认，请核对后重试原请求', { outcomeUnknown: true });
    resolvePending(action);
    return { state: 'received', type: 'session', sessionId, list: result.list };
  } catch (error) {
    return rethrowWriteError(error, action);
  }
}

async function retryCreateSession(action) {
  assertPendingActor(action);
  try {
    const result = await api.createWorkSession(
      action.orderId,
      action.idempotencyKey,
      action.body && typeof action.body === 'object' ? action.body : {},
    );
    const sessionId = result && result.list && result.list.session && result.list.session.id;
    if (!sessionId) throw createAppError('RESULT_UNCONFIRMED', '创建作业次响应异常，结果未确认，请核对后重试原请求', { outcomeUnknown: true });
    resolvePending(action);
    return { state: 'received', type: 'session', sessionId, list: result.list };
  } catch (error) {
    return rethrowWriteError(error, action);
  }
}

function makeBarcodeInput(lineId, barcode, entryMethod, clientKey) {
  return {
    lineId,
    barcode,
    entryMethod: entryMethod === 'scan' ? 'scan' : 'manual',
    pieceCount: 1,
    scanFactId: null,
    clientKey,
  };
}

function makeSelectInput(lineId, bucket, pieceCount, clientKey) {
  const pieceWeightGrams = Number(bucket && bucket.pieceWeightGrams);
  return {
    lineId,
    barcode: null,
    entryMethod: 'select',
    pieceCount,
    unitWeightGrams: pieceWeightGrams,
    scanFactId: null,
    clientKey,
    bucket: {
      batchId: bucket && bucket.batchId ? bucket.batchId : null,
      grade: recovery.normalizeGrade(bucket && bucket.grade),
      pieceWeightGrams,
    },
  };
}

function buildBarcodeDraft(lineId, barcode, entryMethod) {
  const key = newUuid();
  return { clientKey: key, idempotencyKey: key, body: makeBarcodeInput(lineId, barcode, entryMethod, key) };
}

function buildSelectDraft(lineId, bucket, pieceCount) {
  const key = newUuid();
  return { clientKey: key, idempotencyKey: key, body: makeSelectInput(lineId, bucket, pieceCount, key) };
}

async function addItem(orderId, sessionId, itemInput, frozen) {
  assertNoPending();
  if (!itemInput || !itemInput.clientKey) throw createAppError('VALIDATION_ERROR', '缺少稳定的记录标识，请重新填写');
  const guard = normalizeGuard(frozen);
  const body = Object.assign({}, itemInput, guard || {});
  const action = {
    type: 'addItem',
    orderId,
    sessionId,
    lineId: body.lineId,
    clientKey: body.clientKey,
    idempotencyKey: body.clientKey,
    ...(guard || {}),
    actorUsername: currentActor(),
    body,
    createdAt: new Date().toISOString(),
  };
  savePendingAction(action);
  try {
    const result = await api.addWorkItem(orderId, sessionId, body, action.idempotencyKey);
    return await finalizeAdd(action, result);
  } catch (error) {
    return rethrowWriteError(error, action);
  }
}

async function revokeItem(orderId, sessionId, itemId, frozen) {
  assertNoPending();
  const key = newUuid();
  const guard = normalizeGuard(frozen);
  const action = {
    type: 'revoke',
    orderId,
    sessionId,
    itemId,
    reason: null,
    body: null,
    ...(guard || {}),
    idempotencyKey: key,
    actorUsername: currentActor(),
    createdAt: new Date().toISOString(),
  };
  savePendingAction(action);
  try {
    const result = await api.removeWorkItem(orderId, sessionId, itemId, null, key, guard);
    return await finalizeRevoke(action, result);
  } catch (error) {
    return rethrowWriteError(error, action);
  }
}

async function replaceItem(orderId, sessionId, oldItemId, itemInput, reason, frozen) {
  assertNoPending();
  if (!itemInput || !itemInput.clientKey) throw createAppError('VALIDATION_ERROR', '缺少稳定的记录标识，请重新填写');
  const key = itemInput.clientKey;
  const guard = normalizeGuard(frozen);
  const action = {
    type: 'replace',
    orderId,
    sessionId,
    itemId: oldItemId,
    clientKey: key,
    idempotencyKey: key,
    ...(guard || {}),
    actorUsername: currentActor(),
    body: Object.assign({ reason: reason || null, item: itemInput }, guard || {}),
    createdAt: new Date().toISOString(),
  };
  savePendingAction(action);
  try {
    const result = await api.replaceWorkItem(orderId, sessionId, oldItemId, action.body, key);
    return await finalizeReplace(action, result);
  } catch (error) {
    return rethrowWriteError(error, action);
  }
}

function pendingSameAs(action) {
  const current = getPendingAction();
  return Boolean(current && action && current.idempotencyKey === action.idempotencyKey);
}

function originalSessionInactive(originalList) {
  const session = originalList && originalList.session;
  if (!session) return false;
  if (session.status === 'closed') return true;
  return session.tripStatus === 'confirmed' || session.tripStatus === 'cancelled';
}

function tripGuardMismatch(action, currentList) {
  const context = currentList && currentList.context;
  if (!context || typeof context !== 'object') return { confirmed: false, reason: 'context_missing', activeTrip: null };
  const active = context.activeTrip || null;
  const expectedId = action && action.expectedTripId ? action.expectedTripId : null;
  const expectedVehicle = action && action.expectedTripVehicleNo != null ? String(action.expectedTripVehicleNo) : '';
  if (!expectedId) return { confirmed: false, reason: 'guard_missing', activeTrip: active };
  if (!active) return { confirmed: true, reason: 'no_active_trip', activeTrip: null };
  const activeVehicle = active.vehicleNo == null ? '' : String(active.vehicleNo);
  if (active.id !== expectedId) return { confirmed: true, reason: 'trip_changed', activeTrip: active };
  if (activeVehicle !== expectedVehicle) return { confirmed: true, reason: 'vehicle_changed', activeTrip: active };
  return { confirmed: false, reason: 'still_matches', activeTrip: active };
}

/**
 * 仅原账号、显式二次确认后的「原趟已明确变化且核对未执行」解除路径（F01）：
 * - 先读原 session work-list：若已成功/已有历史或目标已解决 → 走既有 resolve 状态机；
 *   若正文/目标冲突 → 保留 pending 并返回 conflict；仅 not_found/not_applied 才继续。
 * - 再读当前 work-list 的服务端上下文：原 expectedTripId/车号已不可能匹配当前活动趟，
 *   或原 session 已关闭/已确认/已取消，才可清理唯一 pending；读失败/仍匹配/缺上下文/不确定一律保留并报错。
 * - createSession 无 guard 或仍存在任何作业会话记录时无法证明“未创建”，一律保留并给出具体原因；
 *   仅 guard 存在、当前活动趟已不匹配且服务端完全没有作业会话记录时才可解除。
 * 不改变 hide/reopen/未知结果/其他账号隔离语义。
 */
async function resolveTripChangedPending() {
  const action = getPendingAction();
  if (!action) return { state: 'none' };
  assertPendingActor(action);

  if (action.type === 'createSession') {
    const guard = action.expectedTripId ? normalizeGuard(action) : null;
    if (!guard) {
      throw createAppError(
        'TRIP_CHANGE_RELEASE_UNSAFE',
        '创建作业次请求未携带原趟校验信息，无法确认未创建或未执行；已保留待确认记录，请先在复核页核对当前作业会话，不要清除本机存储。',
        { pendingAction: action },
      );
    }
    const latestList = await api.getWorkList(action.orderId);
    if (!pendingSameAs(action)) {
      throw createAppError('PENDING_CHANGED_CONCURRENT', '待确认请求已发生变化，未解除，请刷新后重新核对');
    }
    const mismatch = tripGuardMismatch(action, latestList);
    if (!mismatch.confirmed) {
      if (mismatch.reason === 'still_matches') {
        throw createAppError(
          'WORK_TRIP_STILL_MATCHES',
          '原作业趟次仍为当前活动趟，不能按“未执行”解除；请核对清单或重试原请求。',
          { pendingAction: action },
        );
      }
      throw createAppError(
        'TRIP_CHANGE_RELEASE_UNSAFE',
        '无法读取服务端当前趟上下文，已保留待确认记录；请稍后重试核对，不要清除本机存储。',
        { pendingAction: action },
      );
    }
    const session = latestList && latestList.session;
    const latestSession = latestList && latestList.context && latestList.context.latestSession;
    if (session || latestSession) {
      throw createAppError(
        'TRIP_CHANGE_RELEASE_UNSAFE',
        '服务端仍存在作业会话记录，无法确认原创建作业次请求未执行；已保留待确认记录，请先在复核页核对当前作业会话，不要清除本机存储。',
        { pendingAction: action },
      );
    }
    if (!resolvePending(action)) {
      throw createAppError('PENDING_CHANGED_CONCURRENT', '待确认请求已发生变化，未解除，请刷新后重新核对');
    }
    return {
      state: 'released',
      released: true,
      action,
      list: latestList,
      originalList: latestList,
      activeTrip: mismatch.activeTrip || null,
    };
  }

  if (!['addItem', 'revoke', 'replace'].includes(action.type)) return { state: 'none' };
  const guard = action.expectedTripId ? normalizeGuard(action) : null;
  if (!guard) {
    throw createAppError(
      'TRIP_CHANGE_RELEASE_UNSAFE',
      '该待确认请求未携带原趟校验信息，无法核对原趟已失效；已保留待确认记录，请先核对清单或联系管理员，不要清除本机存储。',
      { pendingAction: action },
    );
  }
  if (!action.sessionId) {
    throw createAppError(
      'TRIP_CHANGE_RELEASE_UNSAFE',
      '待确认请求缺少原作业次引用，无法核对原会话清单；已保留待确认记录，请先到本趟复核核对。',
      { pendingAction: action },
    );
  }
  const originalList = await api.getWorkList(action.orderId, action.sessionId);
  if (!pendingSameAs(action)) {
    throw createAppError('PENDING_CHANGED_CONCURRENT', '待确认请求已发生变化，未解除，请刷新后重新核对');
  }
  if (!originalList || !Array.isArray(originalList.items)) {
    throw createAppError(
      'TRIP_CHANGE_RELEASE_UNSAFE',
      '原作业次清单响应异常，无法确认原请求未执行；已保留待确认记录，请稍后重试核对。',
      { pendingAction: action },
    );
  }
  const check =
    action.type === 'addItem'
      ? recovery.classifyRecoveredItem(action, originalList)
      : recovery.verifyActionFromList(action, originalList);
  if (['received', 'history', 'applied', 'resolved'].includes(check.state)) {
    resolvePending(action);
    return Object.assign({}, check, {
      released: false,
      verifiedResolved: true,
      action,
      list: originalList,
    });
  }
  if (check.state === 'conflict') {
    return Object.assign({}, check, {
      released: false,
      conflict: true,
      message: check.message || '原请求对应的记录内容或目标状态冲突，未解除，请核对清单。',
      action,
      list: originalList,
    });
  }
  const latestList = await api.getWorkList(action.orderId);
  if (!pendingSameAs(action)) {
    throw createAppError('PENDING_CHANGED_CONCURRENT', '待确认请求已发生变化，未解除，请刷新后重新核对');
  }
  const mismatch = tripGuardMismatch(action, latestList);
  const originalInactive = originalSessionInactive(originalList);
  if (!mismatch.confirmed && !originalInactive) {
    if (mismatch.reason === 'still_matches') {
      throw createAppError(
        'WORK_TRIP_STILL_MATCHES',
        '原作业趟次仍为当前可用趟次，不能按“未执行”解除；请核对清单或重试原请求。',
        { pendingAction: action },
      );
    }
    throw createAppError(
      'TRIP_CHANGE_RELEASE_UNSAFE',
      '无法确认原作业趟已失效（服务端上下文缺失或不确定），已保留待确认记录；请稍后重试核对，不要清除本机存储。',
      { pendingAction: action },
    );
  }
  if (!resolvePending(action)) {
    throw createAppError('PENDING_CHANGED_CONCURRENT', '待确认请求已发生变化，未解除，请刷新后重新核对');
  }
  return {
    state: 'released',
    released: true,
    action,
    list: latestList,
    originalList,
    activeTrip: mismatch.activeTrip || null,
  };
}

async function verifyPendingAction() {
  const action = getPendingAction();
  if (!action) return { state: 'none' };
  assertPendingActor(action);
  if (action.type === 'createSession') {
    let list = null;
    try {
      list = await api.getWorkList(action.orderId);
    } catch (error) {
      list = null;
    }
    return { state: 'needs_retry', action, list };
  }
  const list = await api.getWorkList(action.orderId, action.sessionId || undefined);
  const check = recovery.verifyActionFromList(action, list);
  if (check.state === 'received' || check.state === 'history' || check.state === 'resolved' || check.state === 'applied') {
    resolvePending(action);
    return Object.assign({}, check, { action, list, state: check.state === 'received' || check.state === 'history' ? check.state : check.state === 'resolved' ? 'resolved' : 'applied' });
  }
  return Object.assign({}, check, { action, list });
}

async function retryPendingAction() {
  const action = getPendingAction();
  if (!action) return { state: 'none' };
  assertPendingActor(action);
  if (action.type === 'createSession') return retryCreateSession(action);
  if (action.type === 'addItem') {
    const list = await api.getWorkList(action.orderId, action.sessionId);
    const check = recovery.classifyRecoveredItem(action, list);
    if (check.state === 'received' || check.state === 'history') {
      resolvePending(action);
      return Object.assign({}, check, { action, list });
    }
    if (check.state === 'conflict') {
      return { state: 'conflict', item: check.item, action, list, message: '该记录标识已用于不同的作业内容，请刷新核对后再提交' };
    }
    try {
      const result = await api.addWorkItem(action.orderId, action.sessionId, action.body, action.idempotencyKey);
      return await finalizeAdd(action, result);
    } catch (error) {
      return rethrowWriteError(error, action);
    }
  }
  if (action.type === 'revoke') {
    const before = await api.getWorkList(action.orderId, action.sessionId);
    const checked = recovery.verifyActionFromList(action, before);
    if (checked.state === 'resolved') {
      resolvePending(action);
      return { state: 'resolved', item: checked.item, action, list: before };
    }
    if (checked.state === 'conflict') {
      return { state: 'conflict', item: checked.item, action, list: before, message: checked.message };
    }
    try {
      const guard = normalizeGuard(action);
      const result = await api.removeWorkItem(
        action.orderId,
        action.sessionId,
        action.itemId,
        action.reason,
        action.idempotencyKey,
        guard,
      );
      return Object.assign(await finalizeRevoke(action, result), { action });
    } catch (error) {
      return rethrowWriteError(error, action);
    }
  }
  if (action.type === 'replace') {
    const before = await api.getWorkList(action.orderId, action.sessionId);
    const checked = recovery.verifyActionFromList(action, before);
    if (checked.state === 'applied') {
      resolvePending(action);
      return { state: 'applied', item: checked.item, oldItem: checked.oldItem, action, list: before };
    }
    if (checked.state === 'conflict') {
      return { state: 'conflict', item: checked.item, oldItem: checked.oldItem, action, list: before, message: checked.message };
    }
    try {
      const result = await api.replaceWorkItem(
        action.orderId,
        action.sessionId,
        action.itemId,
        action.body,
        action.idempotencyKey,
      );
      return Object.assign(await finalizeReplace(action, result), { action });
    } catch (error) {
      return rethrowWriteError(error, action);
    }
  }
  return { state: 'none' };
}

function recoverPendingAction() {
  return verifyPendingAction();
}

function describeOutcomeUnknown(error) {
  return errorText(error);
}

module.exports = {
  PENDING_MESSAGE,
  assertNoPending,
  ensureSession,
  makeBarcodeInput,
  makeSelectInput,
  buildBarcodeDraft,
  buildSelectDraft,
  addItem,
  revokeItem,
  replaceItem,
  verifyPendingAction,
  retryPendingAction,
  recoverPendingAction,
  hidePendingAction,
  reopenPendingAction,
  resolveTripChangedPending,
  normalizeGuard,
  isTripChangedError,
  describeOutcomeUnknown,
};
