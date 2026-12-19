const api = require('./api');
const { createAppError, errorText, isOutcomeUnknown } = require('./errors');
const { newUuid } = require('./uuid');
const { clearPendingAction, getPendingAction, savePendingAction } = require('./pending-action');
const { getSessionMeta } = require('./session');
const recovery = require('./work-recovery');

const PENDING_MESSAGE = '有一笔结果未确认的作业，请先到本趟复核核对或重试原请求';

function currentActor() {
  const meta = getSessionMeta();
  return meta && typeof meta.username === 'string' ? meta.username : '';
}

function actorMismatch(action) {
  const actor = currentActor();
  return Boolean(action && action.actorUsername && actor && action.actorUsername !== actor);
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
  clearPendingAction();
  throw error;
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
    clearPendingAction();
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
    clearPendingAction();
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
    clearPendingAction();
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

async function ensureSession(orderId) {
  const existing = getPendingAction();
  if (existing) {
    assertPendingActor(existing);
    if (existing.type === 'createSession' && existing.orderId === orderId) return retryCreateSession(existing);
    throw createAppError('PENDING_ACTION_EXISTS', PENDING_MESSAGE, { pendingAction: existing });
  }
  const key = newUuid();
  const action = {
    type: 'createSession',
    orderId,
    sessionId: null,
    body: {},
    idempotencyKey: key,
    actorUsername: currentActor(),
    createdAt: new Date().toISOString(),
  };
  savePendingAction(action);
  try {
    const result = await api.createWorkSession(orderId, key);
    const sessionId = result && result.list && result.list.session && result.list.session.id;
    if (!sessionId) throw createAppError('RESULT_UNCONFIRMED', '创建作业次响应异常，结果未确认，请核对后重试原请求', { outcomeUnknown: true });
    clearPendingAction();
    return { state: 'received', type: 'session', sessionId, list: result.list };
  } catch (error) {
    if (error && error.outcomeUnknown) throw Object.assign(error, { pendingAction: action });
    return keepOrThrowUnknown(error, action);
  }
}

async function retryCreateSession(action) {
  assertPendingActor(action);
  try {
    const result = await api.createWorkSession(action.orderId, action.idempotencyKey);
    const sessionId = result && result.list && result.list.session && result.list.session.id;
    if (!sessionId) throw createAppError('RESULT_UNCONFIRMED', '创建作业次响应异常，结果未确认，请核对后重试原请求', { outcomeUnknown: true });
    clearPendingAction();
    return { state: 'received', type: 'session', sessionId, list: result.list };
  } catch (error) {
    if (error && error.outcomeUnknown) throw Object.assign(error, { pendingAction: action });
    return keepOrThrowUnknown(error, action);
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

async function addItem(orderId, sessionId, itemInput) {
  assertNoPending();
  if (!itemInput || !itemInput.clientKey) throw createAppError('VALIDATION_ERROR', '缺少稳定的记录标识，请重新填写');
  const body = Object.assign({}, itemInput);
  const action = {
    type: 'addItem',
    orderId,
    sessionId,
    lineId: body.lineId,
    clientKey: body.clientKey,
    idempotencyKey: body.clientKey,
    actorUsername: currentActor(),
    body,
    createdAt: new Date().toISOString(),
  };
  savePendingAction(action);
  try {
    const result = await api.addWorkItem(orderId, sessionId, body, action.idempotencyKey);
    return await finalizeAdd(action, result);
  } catch (error) {
    if (error && error.keepPending) throw error;
    if (error && error.outcomeUnknown) throw Object.assign(error, { pendingAction: action });
    return keepOrThrowUnknown(error, action);
  }
}

async function revokeItem(orderId, sessionId, itemId) {
  assertNoPending();
  const key = newUuid();
  const action = {
    type: 'revoke',
    orderId,
    sessionId,
    itemId,
    reason: null,
    body: null,
    idempotencyKey: key,
    actorUsername: currentActor(),
    createdAt: new Date().toISOString(),
  };
  savePendingAction(action);
  try {
    const result = await api.removeWorkItem(orderId, sessionId, itemId, null, key);
    return await finalizeRevoke(action, result);
  } catch (error) {
    if (error && error.outcomeUnknown) throw Object.assign(error, { pendingAction: action });
    return keepOrThrowUnknown(error, action);
  }
}

async function replaceItem(orderId, sessionId, oldItemId, itemInput, reason) {
  assertNoPending();
  if (!itemInput || !itemInput.clientKey) throw createAppError('VALIDATION_ERROR', '缺少稳定的记录标识，请重新填写');
  const key = itemInput.clientKey;
  const action = {
    type: 'replace',
    orderId,
    sessionId,
    itemId: oldItemId,
    clientKey: key,
    idempotencyKey: key,
    actorUsername: currentActor(),
    body: { reason: reason || null, item: itemInput },
    createdAt: new Date().toISOString(),
  };
  savePendingAction(action);
  try {
    const result = await api.replaceWorkItem(orderId, sessionId, oldItemId, action.body, key);
    return await finalizeReplace(action, result);
  } catch (error) {
    if (error && error.outcomeUnknown) throw Object.assign(error, { pendingAction: action });
    return keepOrThrowUnknown(error, action);
  }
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
    clearPendingAction();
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
      clearPendingAction();
      return Object.assign({}, check, { action, list });
    }
    if (check.state === 'conflict') {
      return { state: 'conflict', item: check.item, action, list, message: '该记录标识已用于不同的作业内容，请刷新核对后再提交' };
    }
    try {
      const result = await api.addWorkItem(action.orderId, action.sessionId, action.body, action.idempotencyKey);
      return await finalizeAdd(action, result);
    } catch (error) {
      if (error && error.keepPending) throw error;
      if (error && error.outcomeUnknown) throw Object.assign(error, { pendingAction: action });
      return keepOrThrowUnknown(error, action);
    }
  }
  if (action.type === 'revoke') {
    const before = await api.getWorkList(action.orderId, action.sessionId);
    const checked = recovery.verifyActionFromList(action, before);
    if (checked.state === 'resolved') {
      clearPendingAction();
      return { state: 'resolved', item: checked.item, action, list: before };
    }
    if (checked.state === 'conflict') {
      return { state: 'conflict', item: checked.item, action, list: before, message: checked.message };
    }
    try {
      const result = await api.removeWorkItem(
        action.orderId,
        action.sessionId,
        action.itemId,
        action.reason,
        action.idempotencyKey,
      );
      return Object.assign(await finalizeRevoke(action, result), { action });
    } catch (error) {
      if (error && error.outcomeUnknown) throw Object.assign(error, { pendingAction: action });
      return keepOrThrowUnknown(error, action);
    }
  }
  if (action.type === 'replace') {
    const before = await api.getWorkList(action.orderId, action.sessionId);
    const checked = recovery.verifyActionFromList(action, before);
    if (checked.state === 'applied') {
      clearPendingAction();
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
      if (error && error.outcomeUnknown) throw Object.assign(error, { pendingAction: action });
      return keepOrThrowUnknown(error, action);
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
  clearPendingAction,
  describeOutcomeUnknown,
};
