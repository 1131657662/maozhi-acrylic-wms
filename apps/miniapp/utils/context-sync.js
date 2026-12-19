const api = require('./api');
const workClient = require('./work-client');
const pendingRelease = require('./pending-release');
const { createAppError, isOutcomeUnknown } = require('./errors');
const { getPendingAction } = require('./pending-action');
const {
  freezeWorkContext,
  activeTripFromWorkList,
  sessionMatchesActiveTrip,
  presentSiteContext,
} = require('./work-context');

const NO_ACTIVE_TRIP_MESSAGE =
  '当前没有活动趟（可能已确认、取消或等待 Web 开启新趟），已禁止提交；请等待 Web 开启活动趟后重新确认现场。';

function noActiveTripMessage() {
  return NO_ACTIVE_TRIP_MESSAGE;
}

async function fetchCurrentWorkList(orderId, options = {}) {
  return api.getWorkList(orderId, undefined, {
    taskKey: options.taskKey || 'work-context-current',
  });
}

async function ensureForActiveTrip(orderId, activeTrip) {
  const guard = {
    tripId: activeTrip.id,
    tripVehicleNo: activeTrip.vehicleNo == null ? '' : String(activeTrip.vehicleNo),
    tripNo: activeTrip.tripNo,
  };
  let ensured = await workClient.ensureSession(orderId, guard);
  let recoveryResult = ensured && ensured.replayed && ensured.type === 'session' ? ensured : null;
  let newList = ensured && ensured.list ? ensured.list : null;
  let frozen = freezeWorkContext(newList);
  if (!frozen || frozen.tripId !== activeTrip.id) {
    // 原挂起 createSession 的同键重放命中服务端原记录后可能返回原趟原结果（只读回执恢复，不新建）；
    // 若此时 pending 已清且返回的仍不是当前活动趟，则为当前活动趟受控建/取一次新会话（新 key + 当前 guard）。
    if (getPendingAction()) {
      throw createAppError('WORK_CONTEXT_MISMATCH', '服务端未返回当前活动趟的作业次，请重新确认现场后再试');
    }
    ensured = await workClient.ensureSession(orderId, guard);
    newList = ensured && ensured.list ? ensured.list : null;
    frozen = freezeWorkContext(newList);
  }
  if (!frozen || frozen.tripId !== activeTrip.id) {
    throw createAppError('WORK_CONTEXT_MISMATCH', '服务端未返回当前活动趟的作业次，请重新确认现场后再试');
  }
  return { list: newList, frozen, createdSession: true, reused: false, recoveryResult };
}

/**
 * 基于服务端 work-list 绑定当前现场身份（F02）：
 * - 有 context.activeTrip：仅当最新 session 与活动趟同 id/车号/趟号且 open 时复用；
 *   否则用「当前活动趟」guard 调受控 ensureSession 建/取该趟会话并冻结它（绝不冻结旧趟）。
 * - 有 context 但 activeTrip 为空：不冻结旧趟、不启动新趟；返回 noActiveTrip=true，页面必须禁止提交。
 * - 无 context 字段的旧服务：entry 模式保留旧首次建/取会话行为；reconfirm 模式不猜测。
 */
async function bindContextFromList(orderId, list, options = {}) {
  const mode = options.mode === 'reconfirm' ? 'reconfirm' : 'entry';
  const context = list && list.context;
  const hasContext = Boolean(context && typeof context === 'object');
  const activeTrip = activeTripFromWorkList(list);
  if (activeTrip) {
    if (sessionMatchesActiveTrip(list.session, activeTrip)) {
      return {
        list,
        activeTrip,
        frozen: freezeWorkContext(list),
        createdSession: false,
        reused: true,
        noActiveTrip: false,
        contextMissing: false,
        pendingBlocked: false,
      };
    }
    let ensured;
    try {
      ensured = await ensureForActiveTrip(orderId, activeTrip);
    } catch (error) {
      if (
        getPendingAction() &&
        error &&
        (error.code === 'PENDING_ACTION_EXISTS' ||
          error.code === 'PENDING_ACTOR_MISMATCH' ||
          error.code === 'WORK_TRIP_CHANGED' ||
          error.code === 'IDEMPOTENCY_CONFLICT' ||
          isOutcomeUnknown(error))
      ) {
        // 有待确认请求时入页只读提示，不自动解除/不继续绑定；交由页面核对/重试/显式确认流程。
        return {
          list,
          activeTrip,
          frozen: null,
          createdSession: false,
          reused: false,
          noActiveTrip: false,
          contextMissing: false,
          pendingBlocked: true,
        };
      }
      throw error;
    }
    return {
      list: ensured.list,
      activeTrip,
      frozen: ensured.frozen,
      createdSession: ensured.createdSession,
      reused: ensured.reused,
      recoveryResult: ensured.recoveryResult || null,
      noActiveTrip: false,
      contextMissing: false,
      pendingBlocked: false,
    };
  }
  if (hasContext) {
    if (mode === 'entry' && list && !list.session) {
      // 保留旧首次使用行为：尚无任何作业会话且没有活动趟时，由服务端 ensureActiveTrip 建/取首趟会话。
      try {
        const ensured = await workClient.ensureSession(orderId);
        const newList = ensured && ensured.list ? ensured.list : list;
        return {
          list: newList,
          activeTrip: activeTripFromWorkList(newList),
          frozen: freezeWorkContext(newList),
          createdSession: true,
          reused: false,
          noActiveTrip: false,
          contextMissing: false,
          pendingBlocked: false,
        };
      } catch (error) {
        if (
          error &&
          (error.code === 'PENDING_ACTION_EXISTS' ||
            error.code === 'PENDING_ACTOR_MISMATCH' ||
            isOutcomeUnknown(error))
        ) {
          return {
            list,
            activeTrip: null,
            frozen: null,
            createdSession: false,
            reused: false,
            noActiveTrip: false,
            contextMissing: false,
            pendingBlocked: true,
          };
        }
        throw error;
      }
    }
    return {
      list,
      activeTrip: null,
      frozen: null,
      createdSession: false,
      reused: false,
      noActiveTrip: true,
      contextMissing: false,
      pendingBlocked: false,
    };
  }
  if (mode === 'entry') {
    if (!list || !list.session) {
      try {
        const ensured = await workClient.ensureSession(orderId);
        const newList = ensured && ensured.list ? ensured.list : list;
        return {
          list: newList,
          activeTrip: null,
          frozen: freezeWorkContext(newList),
          createdSession: true,
          reused: false,
          noActiveTrip: false,
          contextMissing: false,
          pendingBlocked: false,
        };
      } catch (error) {
        if (
          error &&
          (error.code === 'PENDING_ACTION_EXISTS' ||
            error.code === 'PENDING_ACTOR_MISMATCH' ||
            isOutcomeUnknown(error))
        ) {
          return {
            list,
            activeTrip: null,
            frozen: null,
            createdSession: false,
            reused: false,
            noActiveTrip: false,
            contextMissing: false,
            pendingBlocked: true,
          };
        }
        throw error;
      }
    }
    return {
      list,
      activeTrip: null,
      frozen: freezeWorkContext(list),
      createdSession: false,
      reused: false,
      noActiveTrip: false,
      contextMissing: false,
      pendingBlocked: false,
    };
  }
  return {
    list,
    activeTrip: null,
    frozen: null,
    createdSession: false,
    reused: false,
    noActiveTrip: false,
    contextMissing: true,
    pendingBlocked: false,
  };
}

async function readAndBindCurrent(orderId, options = {}) {
  const list = await fetchCurrentWorkList(orderId, options);
  const binding = await bindContextFromList(orderId, list, options);
  return binding;
}

/**
 * 显式重新确认/解除前的统一安全闸门（委托 pending-release）：
 * - 无 pending：直接继续；
 * - 有 pending：先核对原请求；已成功走恢复状态机；仍待确认且带合法 409 证据时经统一二次确认后才解除；
 * - 无证据/仍匹配/冲突/读失败/取消均保留并停止，只有确定 cleared 才允许继续重新绑定当前趟。
 */
async function clearPendingForReconfirm() {
  return pendingRelease.reconcilePendingForReconfirm();
}

module.exports = {
  NO_ACTIVE_TRIP_MESSAGE,
  noActiveTripMessage,
  fetchCurrentWorkList,
  bindContextFromList,
  readAndBindCurrent,
  clearPendingForReconfirm,
  presentSiteContext,
};
