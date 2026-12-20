const api = require('./api');
const { createAppError, errorText, isOutcomeUnknown } = require('./errors');
const { newUuid } = require('./uuid');
const pendingStore = require('./pending-action');
const { getPendingAction, savePendingAction } = pendingStore;
const { getSessionMeta } = require('./session');
const recovery = require('./work-recovery');
const { presentSiteContext } = require('./work-context');

const PENDING_MESSAGE = '有一笔结果未确认的作业，请先核对结果或重试上一笔操作';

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
      '有一笔待确认作业属于其他账号，请使用原账号登录核对；当前账号不会重试或清除这笔操作',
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
      error.message || '结果未确认，请核对本趟记录后重试上一笔操作',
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
 * 从错误对象提取“服务端明确拒绝且原请求未执行”的核对证据：
 * 仅 409 + WORK_TRIP_CHANGED + details(响应 data).idempotencyChecked === true。
 * timeout/网络/500/409 无该字段/两次 GET 快照一律不产生证据。
 */
function tripGuardEvidenceFromError(error) {
  if (!error) return null;
  if (error.code !== 'WORK_TRIP_CHANGED') return null;
  if (Number(error.status) !== 409) return null;
  const details = error.details && typeof error.details === 'object' ? error.details : null;
  if (!details || details.idempotencyChecked !== true) return null;
  return {
    errorCode: 'WORK_TRIP_CHANGED',
    status: 409,
    idempotencyChecked: true,
    idempotencyKey: null,
    actionType: null,
    orderId: details.orderId || null,
    expectedTripId: details.expectedTripId || null,
    expectedTripVehicleNo:
      details.expectedTripVehicleNo === null || details.expectedTripVehicleNo === undefined
        ? ''
        : String(details.expectedTripVehicleNo),
    activeTrip: details.activeTrip || null,
    latestSession: details.latestSession || null,
  };
}

/** 待确认记录是否带有合法的 409 明确未执行证据（解除的唯一依据）。 */
function hasValidTripGuardEvidence(action) {
  const evidence = action && action.tripGuardEvidence;
  if (!evidence || typeof evidence !== 'object') return false;
  if (evidence.errorCode !== 'WORK_TRIP_CHANGED') return false;
  if (Number(evidence.status) !== 409) return false;
  if (evidence.idempotencyChecked !== true) return false;
  if (!action.idempotencyKey || evidence.idempotencyKey !== action.idempotencyKey) return false;
  if (!action.type || evidence.actionType !== action.type) return false;
  if (action.expectedTripId && evidence.expectedTripId && evidence.expectedTripId !== action.expectedTripId) {
    return false;
  }
  return typeof evidence.recordedAt === 'string' && evidence.recordedAt.length > 0;
}

/**
 * 把 409 明确未执行证据持久写入当前 pending（仅原账号、同 key/同动作、当前 pending 未变时）。
 * 不清除 pending，不改原 key/正文/原趟身份。
 */
function recordTripGuardEvidence(action, error) {
  const fromError = tripGuardEvidenceFromError(error);
  if (!fromError || !action) return null;
  const current = getPendingAction();
  if (!current) return null;
  if (current.idempotencyKey !== action.idempotencyKey || current.type !== action.type) return null;
  if (actorMismatch(current)) return null;
  if (action.expectedTripId && current.expectedTripId && current.expectedTripId !== action.expectedTripId) return null;
  // 同一 pending 已持有同 key/同动作/同原趟的合法证据时保持原证据（含时间）稳定：
  // 重复核对/取消确认不改变原记录，仍满足“待确认记录未变”。
  if (
    hasValidTripGuardEvidence(current) &&
    (!current.expectedTripId || current.tripGuardEvidence.expectedTripId === current.expectedTripId)
  ) {
    Object.assign(action, { tripGuardEvidence: current.tripGuardEvidence });
    return current.tripGuardEvidence;
  }
  const evidence = Object.assign({}, fromError, {
    idempotencyKey: current.idempotencyKey,
    actionType: current.type,
    orderId: current.orderId || fromError.orderId || null,
    expectedTripId: current.expectedTripId || fromError.expectedTripId || null,
    expectedTripVehicleNo:
      current.expectedTripVehicleNo !== null && current.expectedTripVehicleNo !== undefined
        ? String(current.expectedTripVehicleNo)
        : fromError.expectedTripVehicleNo,
    recordedAt: new Date().toISOString(),
  });
  const updated = Object.assign({}, current, { tripGuardEvidence: evidence });
  savePendingAction(updated);
  Object.assign(action, { tripGuardEvidence: evidence });
  return evidence;
}

/**
 * 解除前的统一安全校验（核心，页面不得绕过）：
 * 原账号、原动作/原 key、合法 409 证据、当前 pending 未变。
 */
function inspectPendingRelease(action) {
  const current = getPendingAction();
  if (!current) {
    return { ok: false, code: 'NO_PENDING_ACTION', message: '当前没有待确认的操作' };
  }
  if (action && (current.idempotencyKey !== action.idempotencyKey || current.type !== action.type)) {
    return {
      ok: false,
      code: 'PENDING_CHANGED_CONCURRENT',
      message: '待确认的操作已发生变化，未解除，请刷新后重新核对',
      action: current,
    };
  }
  if (actorMismatch(current)) {
    return {
      ok: false,
      code: 'PENDING_ACTOR_MISMATCH',
      message: '有一笔待确认作业属于其他账号，请使用原账号登录核对；当前账号不会重试或清除这笔操作',
      action: current,
    };
  }
  if (!hasValidTripGuardEvidence(current)) {
    return {
      ok: false,
      code: 'TRIP_CHANGE_RELEASE_UNSAFE',
      message:
        '尚未核对到“原趟已变化且上一笔未执行”的明确结果；仅超时、断网、服务异常、结果未确认或本趟记录变化不能作为解除依据。已保留待确认提示，请先核对本趟记录或重试上一笔操作。',
      action: current,
    };
  }
  return { ok: true, evidence: current.tripGuardEvidence, action: current };
}

/**
 * 写请求失败统一处理：
 * - 409 WORK_TRIP_CHANGED：保留原 pending（原 session/body/key/guard）；仅当服务端带
 *   idempotencyChecked:true 时持久记录 tripGuardEvidence，交页面刷新上下文提示重新确认；
 * - 结果未知：保留原 pending 并原样抛出；
 * - 409 IDEMPOTENCY_CONFLICT（同 key 不同正文）：保留 pending，不解除、不当成功；
 * - 其他明确 4xx：原账号才可清理本次 pending。
 */
function rethrowWriteError(error, action) {
  if (error && error.keepPending) throw Object.assign(error, { pendingAction: action, keepPending: true });
  if (isTripChangedError(error)) {
    const info = tripGuardEvidenceFromError(error);
    const recorded = info ? recordTripGuardEvidence(action, error) : null;
    throw Object.assign(error, {
      keepPending: true,
      tripChanged: true,
      pendingAction: action,
      idempotencyChecked: Boolean(info && info.idempotencyChecked),
      tripGuardEvidence: recorded || info || null,
      evidenceRecorded: Boolean(recorded),
    });
  }
  if (error && error.code === 'IDEMPOTENCY_CONFLICT') {
    throw Object.assign(error, {
      keepPending: true,
      pendingConflict: true,
      pendingAction: action,
      tripGuardEvidence: null,
    });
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
  return createAppError('RESULT_UNCONFIRMED', '已有响应但清单暂未显示该记录，请核对后重试上一笔操作', {
    outcomeUnknown: true,
    keepPending: true,
    pendingAction: action,
  });
}

function conflictError(action, item) {
  return createAppError(
    'CLIENT_KEY_CONFLICT',
    '这次提交与已有记录内容不一致，请刷新核对后再提交',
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

/**
 * R6.1 整单保存结果收口（权威优先）：只认原 save 请求（或原 key 重放）的 2xx 明确结果。
 * - 2xx outcome='applied'：原保存已生效（或本次同键重放成功执行）→ 先按原账号/原 key 清该条
 *   pending，再刷新最新清单仅供展示；后续快照变化不反过来误判成功为冲突/他人已处理；
 * - 2xx 但无明确 applied：结果仍未确认，保留原 pending；不得用 GET 快照推断。
 * 版本冲突/原趟变化/同键异正文/持续超时由 replaySavePending 的 catch 分支处理。
 */
async function finalizeSave(action, result) {
  if (!result || result.outcome !== 'applied') {
    throw createAppError('RESULT_UNCONFIRMED', '数量调整结果暂未确认，请保留待确认提示并再次核对或重试上一笔操作', {
      outcomeUnknown: true,
      keepPending: true,
      pendingAction: action,
    });
  }
  resolvePending(action);
  const originalList = result.list && Array.isArray(result.list.items) ? result.list : null;
  const refreshed = await refreshList(action.orderId, action.sessionId, originalList);
  const list = refreshed.list;
  return {
    state: 'applied',
    saved: true,
    appliedCount: Array.isArray(action.operations) ? action.operations.length : 0,
    list,
    originalList,
    outcome: result.outcome,
    refreshFailed: refreshed.refreshFailed,
  };
}

const SAVE_VERSION_CONFLICT_MESSAGE =
  '原保存未执行，本趟记录或目标已被其他操作更新，请刷新核对后重新调整';

/**
 * R6.1 saveWorkList 结果未知后的权威恢复：核对（verify）与重试（retry）共用。
 * 必须用原账号、原 idempotencyKey、原 body（原 version/operations/guard）直接重放既有 save，
 * 由服务端 replay-first 决定：返回原成功结果、同键异正文 409、原趟未执行 409 或版本冲突 409。
 * 不得先 GET 快照 classifySaveOperations 跳过重放；不换 key、不改原正文、不清缓存。
 */
async function replaySavePending(action) {
  let result;
  try {
    result = await api.saveWorkList(action.orderId, action.sessionId, action.body, action.idempotencyKey);
  } catch (error) {
    if (isTripChangedError(error)) {
      if (tripGuardEvidenceFromError(error)) recordTripGuardEvidence(action, error);
      const pendingNow = getPendingAction();
      if (pendingNow && pendingNow.idempotencyKey === action.idempotencyKey && hasValidTripGuardEvidence(pendingNow)) {
        return {
          state: 'needs_confirmation',
          action: pendingNow,
          keepPending: true,
          evidence: pendingNow.tripGuardEvidence,
          message: '已核对：原趟已变化，上一笔操作未执行；待确认提示仍保留，需二次确认后才能解除。',
        };
      }
      return {
        state: 'blocked',
        action: pendingNow || action,
        keepPending: true,
        code: error && error.code,
        message: '原趟已变化，但尚未取得上一笔未执行的明确结果，已保留待确认提示；请核对本趟记录或重试上一笔操作。',
      };
    }
    if (error && error.code === 'IDEMPOTENCY_CONFLICT') {
      return {
        state: 'conflict',
        code: 'IDEMPOTENCY_CONFLICT',
        action: getPendingAction() || action,
        keepPending: true,
        message: '这次提交与已有内容不一致，未解除；请核对上一笔操作与本趟记录。',
      };
    }
    if (error && error.code === 'WORK_LIST_CONFLICT' && Number(error.status) === 409) {
      // replay-first 未命中后版本不符：原请求未执行；仅按原账号/原 key 清理该条 pending。
      resolvePending(action);
      return {
        state: 'rejected',
        reason: 'VERSION_CONFLICT',
        action,
        code: 'WORK_LIST_CONFLICT',
        status: 409,
        message: SAVE_VERSION_CONFLICT_MESSAGE,
      };
    }
    if (isOutcomeUnknown(error) || (error && error.outcomeUnknown)) {
      return {
        state: 'unconfirmed',
        action: getPendingAction() || action,
        keepPending: true,
        outcomeUnknown: true,
        code: error && error.code,
        message: errorText(error),
      };
    }
    if (error && error.keepPending) {
      return {
        state: 'unconfirmed',
        action: getPendingAction() || action,
        keepPending: true,
        code: error && error.code,
        message: errorText(error),
      };
    }
    // 其他明确 4xx：服务端明确拒绝原请求（非解除），按原账号/原 key 清理该条 pending。
    resolvePending(action);
    return {
      state: 'rejected',
      action,
      code: error && error.code,
      status: error && error.status,
      message: errorText(error),
    };
  }
  const outcome = await finalizeSave(action, result);
  return Object.assign({}, outcome, { action, replayed: true });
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
    if (!sessionId) throw createAppError('RESULT_UNCONFIRMED', '开启本趟作业的响应异常，结果未确认，请核对后重试上一笔操作', { outcomeUnknown: true });
    resolvePending(action);
    return { state: 'received', type: 'session', sessionId, list: result.list };
  } catch (error) {
    return rethrowWriteError(error, action);
  }
}

function originalBody(action) {
  return action && action.body && typeof action.body === 'object' ? action.body : {};
}

async function refreshLatestWorkList(orderId, fallbackList) {
  try {
    const list = await api.getWorkList(orderId);
    if (list && Array.isArray(list.items)) return { list, refreshFailed: false };
  } catch (error) {
    // 原创建结果已由服务端同键重放确认；最新清单刷新失败不改变已收到的事实。
  }
  if (fallbackList && Array.isArray(fallbackList.items)) return { list: fallbackList, refreshFailed: true };
  return { list: null, refreshFailed: true };
}

/**
 * 用原 key + 原正文同键重放创建作业次（verify/retry/ensureSession 挂起项共用）：
 * - 命中服务端原幂等记录：返回原结果（sessionId/原 list），清 pending（仅原账号/同 key），
 *   并再取最新 work-list 状态（latestList/latestSite）供页面刷新展示；
 * - 未命中且 409 带 idempotencyChecked:true：持久写入 tripGuardEvidence，不自动清除，抛出交上层处理；
 * - 同键不同正文冲突：保留 pending；超时/断网/500：仅 outcome unknown，保留原请求且不产生证据。
 */
async function replayCreateSession(action) {
  assertPendingActor(action);
  let result;
  try {
    result = await api.createWorkSession(action.orderId, action.idempotencyKey, originalBody(action));
  } catch (error) {
    return rethrowWriteError(error, action);
  }
  const sessionId = result && result.list && result.list.session && result.list.session.id;
  if (!sessionId) {
      throw createAppError('RESULT_UNCONFIRMED', '开启本趟作业的响应异常，结果未确认，请核对后重试上一笔操作', {
      outcomeUnknown: true,
      keepPending: true,
      pendingAction: action,
    });
  }
  resolvePending(action);
  const refreshed = await refreshLatestWorkList(action.orderId, result.list);
  const latestList = refreshed.list;
  return {
    state: 'received',
    type: 'session',
    sessionId,
    list: latestList || result.list,
    originalList: result.list,
    latestList,
    latestSite: latestList ? presentSiteContext(null, latestList) : null,
    replayed: true,
    refreshFailed: refreshed.refreshFailed,
    outcome: result.outcome,
  };
}

async function retryCreateSession(action) {
  return replayCreateSession(action);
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
  if (!itemInput || !itemInput.clientKey) throw createAppError('VALIDATION_ERROR', '本次登记内容不完整，请重新填写');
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
  if (!itemInput || !itemInput.clientKey) throw createAppError('VALIDATION_ERROR', '本次登记内容不完整，请重新填写');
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

/**
 * R5：一次提交多条数量调整（撤/减一包/换包/补足差额）。
 * 使用现有 saveWorkList 单事务 + version 乐观锁；任一操作失败整体回滚。
 * 原 key/原正文/原 guard 在结果未知时原样保留，供核对/同键重试/统一解除。
 */
async function saveWorkList(orderId, sessionId, operations, version, frozen) {
  assertNoPending();
  if (!Array.isArray(operations) || operations.length === 0) {
    throw createAppError('VALIDATION_ERROR', '没有需要保存的数量调整');
  }
  if (!Number.isInteger(version) || version < 0) {
    throw createAppError('VALIDATION_ERROR', '清单已变化，请刷新后重试');
  }
  const key = newUuid();
  const guard = normalizeGuard(frozen);
  const body = Object.assign({ version, operations }, guard || {});
  const action = {
    type: 'saveWorkList',
    orderId,
    sessionId,
    clientKey: key,
    idempotencyKey: key,
    version,
    operations,
    ...(guard || {}),
    actorUsername: currentActor(),
    body,
    createdAt: new Date().toISOString(),
  };
  savePendingAction(action);
  try {
    const result = await api.saveWorkList(orderId, sessionId, body, key);
    return await finalizeSave(action, result);
  } catch (error) {
    return rethrowWriteError(error, action);
  }
}

function pendingSameAs(action) {
  const current = getPendingAction();
  return Boolean(current && action && current.idempotencyKey === action.idempotencyKey);
}

async function replayPendingWrite(action) {
  if (action.type === 'addItem') {
    const result = await api.addWorkItem(action.orderId, action.sessionId, action.body, action.idempotencyKey);
    return await finalizeAdd(action, result);
  }
  if (action.type === 'revoke') {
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
  }
  if (action.type === 'replace') {
    const result = await api.replaceWorkItem(
      action.orderId,
      action.sessionId,
      action.itemId,
      action.body,
      action.idempotencyKey,
    );
    return Object.assign(await finalizeReplace(action, result), { action });
  }
  if (action.type === 'saveWorkList') {
    const result = await api.saveWorkList(action.orderId, action.sessionId, action.body, action.idempotencyKey);
    return Object.assign(await finalizeSave(action, result), { action });
  }
  throw createAppError('PENDING_CHANGE_UNKNOWN', '不支持的待确认动作类型');
}

/**
 * R4：只有 pending 上持久化的 409 明确未执行证据（WORK_TRIP_CHANGED + idempotencyChecked:true）
 * 才是解除依据。不再读取原会话/当前上下文快照推断；timeout/网络/500/409 无证据/两次 GET 变化一律保留。
 * 解除前重新校验原账号、原动作/原 key、合法证据、当前 pending 未变（含证据时间）。
 */
async function resolveTripChangedPending(expectedAction) {
  const action = getPendingAction();
  if (!action) return { state: 'none' };
  assertPendingActor(action);
  const safety = inspectPendingRelease(action);
  if (!safety.ok) {
    throw createAppError(safety.code, safety.message, { pendingAction: action });
  }
  // 让出一次微任务，并在清理前再次核对当前 pending 未变（含确认弹窗期间被替换的并发保护）。
  await Promise.resolve();
  const current = getPendingAction();
  const originalEvidence = action.tripGuardEvidence;
  const currentEvidence = current && current.tripGuardEvidence;
  const expectedEvidence = expectedAction && expectedAction.tripGuardEvidence;
  if (
    !current ||
    current.idempotencyKey !== action.idempotencyKey ||
    current.type !== action.type ||
    !hasValidTripGuardEvidence(current) ||
    !originalEvidence ||
    !currentEvidence ||
    currentEvidence.recordedAt !== originalEvidence.recordedAt ||
    (expectedAction &&
      (!expectedEvidence ||
        current.idempotencyKey !== expectedAction.idempotencyKey ||
        current.type !== expectedAction.type ||
        currentEvidence.recordedAt !== expectedEvidence.recordedAt))
  ) {
    throw createAppError('PENDING_CHANGED_CONCURRENT', '待确认的操作已发生变化，未解除，请刷新后重新核对');
  }
  if (!resolvePending(current)) {
    throw createAppError('PENDING_CHANGED_CONCURRENT', '待确认的操作已发生变化，未解除，请刷新后重新核对');
  }
  return {
    state: 'released',
    released: true,
    action: current,
    evidence: currentEvidence,
    activeTrip: currentEvidence.activeTrip || null,
    latestSession: currentEvidence.latestSession || null,
    releasedAt: new Date().toISOString(),
  };
}

async function verifyCreateSession(action) {
  try {
    return await replayCreateSession(action);
  } catch (error) {
    if (isTripChangedError(error)) {
      if (tripGuardEvidenceFromError(error)) recordTripGuardEvidence(action, error);
      const pendingNow = getPendingAction();
      if (pendingNow && pendingNow.idempotencyKey === action.idempotencyKey && hasValidTripGuardEvidence(pendingNow)) {
        return {
          state: 'needs_confirmation',
          type: 'session',
          action: pendingNow,
          keepPending: true,
          evidence: pendingNow.tripGuardEvidence,
          message: '已核对：原趟已变化，上一笔操作未执行；待确认提示仍保留，需二次确认后才能解除。',
        };
      }
      return {
        state: 'blocked',
        type: 'session',
        action: pendingNow || action,
        keepPending: true,
        code: error.code,
        message: '原趟已变化，但尚未取得上一笔未执行的明确结果，已保留待确认提示；请核对本趟记录或重试上一笔操作。',
      };
    }
    if (error && error.code === 'IDEMPOTENCY_CONFLICT') {
      return {
        state: 'conflict',
        type: 'session',
        code: 'IDEMPOTENCY_CONFLICT',
        action: getPendingAction() || action,
        keepPending: true,
        message: '这次提交与已有内容不一致，未解除；请核对上一笔操作与本趟记录。',
      };
    }
    if (isOutcomeUnknown(error) || (error && error.outcomeUnknown)) {
      return {
        state: 'unconfirmed',
        type: 'session',
        action: getPendingAction() || action,
        keepPending: true,
        outcomeUnknown: true,
        code: error && error.code,
        message: errorText(error),
      };
    }
    if (error && error.keepPending) {
      return {
        state: 'unconfirmed',
        type: 'session',
        action: getPendingAction() || action,
        keepPending: true,
        code: error && error.code,
        message: errorText(error),
      };
    }
    if (!getPendingAction()) {
      return {
        state: 'rejected',
        type: 'session',
        action,
        code: error && error.code,
        status: error && error.status,
        message: errorText(error),
      };
    }
    throw error;
  }
}

/**
 * R4 核对原请求（不解除、不清缓存、不换 key）：
 * - createSession：原 key + 原正文同键重放 POST work-sessions；
 * - addItem/revoke/replace：先读原作业次清单；已成功/已历史/冲突按状态机呈现；
 *   尚未体现时用原 key + 原正文重放，服务端 replay-first 决定返回原结果还是带证据 409。
 * 返回状态：received/history/resolved/applied（已清 pending）、needs_confirmation（证据已写 pending）、
 * conflict（保留）、unconfirmed/blocked（保留）、rejected（明确 4xx 拒绝后按原状态机清理）。
 */
async function verifyPendingAction() {
  const action = getPendingAction();
  if (!action) return { state: 'none' };
  assertPendingActor(action);
  if (action.type === 'createSession') return verifyCreateSession(action);
  // R6.1：saveWorkList 结果未知必须以原 key 直接重放原 save，不能先 GET 快照推断。
  if (action.type === 'saveWorkList') return replaySavePending(action);
  if (!['addItem', 'revoke', 'replace'].includes(action.type)) return { state: 'none' };

  let list = null;
  try {
    list = await api.getWorkList(action.orderId, action.sessionId || undefined);
  } catch (error) {
    // 读失败：保留原 pending 与原现场，由页面/协调器提示稍后重试核对。
    throw error;
  }
  if (!pendingSameAs(action)) {
    return { state: 'blocked', action, keepPending: true, message: '待确认的操作已发生变化，未解除，请刷新后重新核对。' };
  }
  const check = recovery.verifyActionFromList(action, list);
  if (['received', 'history', 'resolved', 'applied'].includes(check.state)) {
    resolvePending(action);
    return Object.assign({}, check, { action, list });
  }
  if (check.state === 'conflict') {
    return Object.assign({}, check, {
      action,
      list,
      keepPending: true,
      message: check.message || '上一笔操作对应的记录内容或目标状态冲突，未解除，请核对本趟记录。',
    });
  }
  try {
    const outcome = await replayPendingWrite(action);
    if (outcome && outcome.state === 'conflict') {
      return Object.assign({}, outcome, {
        action,
        keepPending: true,
        message: outcome.message || '上一笔操作的内容或目标状态冲突，未解除，请核对本趟记录。',
      });
    }
    if (outcome && ['received', 'history', 'resolved', 'applied'].includes(outcome.state)) {
      return Object.assign({}, outcome, { action });
    }
    return Object.assign({}, outcome || {}, {
      state: (outcome && outcome.state) || 'unconfirmed',
      action: getPendingAction() || action,
      keepPending: true,
    });
  } catch (error) {
    if (isTripChangedError(error)) {
      if (tripGuardEvidenceFromError(error)) recordTripGuardEvidence(action, error);
      const pendingNow = getPendingAction();
      if (pendingNow && pendingNow.idempotencyKey === action.idempotencyKey && hasValidTripGuardEvidence(pendingNow)) {
        return {
          state: 'needs_confirmation',
          action: pendingNow,
          keepPending: true,
          evidence: pendingNow.tripGuardEvidence,
          message: '已核对：原趟已变化，上一笔操作未执行；待确认提示仍保留，需二次确认后才能解除。',
        };
      }
      return {
        state: 'blocked',
        action: pendingNow || action,
        keepPending: true,
        code: error.code,
        message: '原趟已变化，但尚未取得上一笔未执行的明确结果，已保留待确认提示；请核对本趟记录或重试上一笔操作。',
      };
    }
    if (error && error.code === 'IDEMPOTENCY_CONFLICT') {
      return {
        state: 'conflict',
        code: 'IDEMPOTENCY_CONFLICT',
        action: getPendingAction() || action,
        keepPending: true,
        message: '这次提交与已有内容不一致，未解除；请核对上一笔操作与本趟记录。',
      };
    }
    if (error && (error.code === 'CLIENT_KEY_CONFLICT' || error.pendingConflict)) {
      return {
        state: 'conflict',
        code: error.code,
        action: getPendingAction() || action,
        keepPending: true,
        message: error.message || '上一笔操作内容冲突，未解除，请核对本趟记录。',
      };
    }
    if (isOutcomeUnknown(error) || (error && error.outcomeUnknown)) {
      return {
        state: 'unconfirmed',
        action: getPendingAction() || action,
        keepPending: true,
        outcomeUnknown: true,
        code: error && error.code,
        message: errorText(error),
      };
    }
    if (error && error.keepPending) {
      return {
        state: 'unconfirmed',
        action: getPendingAction() || action,
        keepPending: true,
        code: error && error.code,
        message: errorText(error),
      };
    }
    // 其他明确 4xx：服务端已明确拒绝该原请求（非解除），按原账号/原 key 清理本次 pending。
    resolvePending(action);
    return {
      state: 'rejected',
      action,
      code: error && error.code,
      status: error && error.status,
      message: errorText(error),
    };
  }
}

async function retryPendingAction() {
  const action = getPendingAction();
  if (!action) return { state: 'none' };
  assertPendingActor(action);
  if (action.type === 'createSession') return retryCreateSession(action);
  // R6.1：saveWorkList 的重试入口同样直接原 key 重放原 save（不先 GET 快照分类）。
  if (action.type === 'saveWorkList') return replaySavePending(action);
  if (action.type === 'addItem') {
    const list = await api.getWorkList(action.orderId, action.sessionId);
    const check = recovery.classifyRecoveredItem(action, list);
    if (check.state === 'received' || check.state === 'history') {
      resolvePending(action);
      return Object.assign({}, check, { action, list });
    }
    if (check.state === 'conflict') {
    return { state: 'conflict', item: check.item, action, list, message: '这次提交与已有记录内容不一致，请刷新核对后再提交' };
    }
    try {
      return await replayPendingWrite(action);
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
      return await replayPendingWrite(action);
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
      return await replayPendingWrite(action);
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
  saveWorkList,
  verifyPendingAction,
  retryPendingAction,
  recoverPendingAction,
  hidePendingAction,
  reopenPendingAction,
  resolveTripChangedPending,
  inspectPendingRelease,
  hasValidTripGuardEvidence,
  tripGuardEvidenceFromError,
  normalizeGuard,
  isTripChangedError,
  describeOutcomeUnknown,
};
