const api = require('./api');
const workClient = require('./work-client');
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
  const ensured = await workClient.ensureSession(orderId, {
    tripId: activeTrip.id,
    tripVehicleNo: activeTrip.vehicleNo == null ? '' : String(activeTrip.vehicleNo),
    tripNo: activeTrip.tripNo,
  });
  const newList = ensured && ensured.list ? ensured.list : null;
  const frozen = freezeWorkContext(newList);
  if (!frozen || frozen.tripId !== activeTrip.id) {
    throw createAppError('WORK_CONTEXT_MISMATCH', '服务端未返回当前活动趟的作业次，请重新确认现场后再试');
  }
  return { list: newList, frozen, createdSession: true, reused: false };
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
    const ensured = await ensureForActiveTrip(orderId, activeTrip);
    return {
      list: ensured.list,
      activeTrip,
      frozen: ensured.frozen,
      createdSession: ensured.createdSession,
      reused: ensured.reused,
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
 * 显式重新确认/解除前的安全闸门：
 * - 无 pending：直接继续；
 * - 有 pending：调用 resolveTripChangedPending（核对原会话+当前上下文；已成功走恢复状态机，冲突/不安全/读失败均保留并停止）；
 * - 只有确定 cleared（released 或 verifiedResolved）才允许继续重新绑定当前趟。
 */
async function clearPendingForReconfirm() {
  if (!getPendingAction()) return { cleared: true };
  const result = await workClient.resolveTripChangedPending();
  if (!result || result.state === 'none') return { cleared: true };
  if (result.released) return { cleared: true, releaseResult: result };
  if (['received', 'history', 'applied', 'resolved'].includes(result.state)) {
    return { cleared: true, recoveryResult: result };
  }
  if (result.state === 'conflict') {
    return {
      cleared: false,
      result,
      message: result.message || '原请求对应的记录内容或目标状态冲突，未解除；请先核对清单。',
    };
  }
  return { cleared: false, result, message: '无法确认原请求未执行，已保留待确认记录，请先核对清单。' };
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
