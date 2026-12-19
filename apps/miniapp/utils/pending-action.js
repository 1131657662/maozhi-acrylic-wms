const { STORAGE_KEYS } = require('./constants');

let memoryPending = null;

function isValidRecord(record) {
  return Boolean(record && typeof record === 'object' && record.type && record.idempotencyKey);
}

function actorOf(actorUsername) {
  return typeof actorUsername === 'string' ? actorUsername : '';
}

/** 记录带原账号时，只允许原账号操作；旧版无账号字段的记录按兼容规则允许当前账号操作。 */
function actorMatches(action, actorUsername) {
  if (!action) return false;
  const owner = actorOf(action.actorUsername);
  if (!owner) return true;
  return owner === actorOf(actorUsername);
}

function readStored() {
  try {
    const stored = wx.getStorageSync(STORAGE_KEYS.pendingAction);
    if (isValidRecord(stored)) return stored;
  } catch (error) {
    // 存储不可用时回退当前运行内存态。
  }
  return null;
}

function persist(record) {
  memoryPending = record;
  try {
    wx.setStorageSync(STORAGE_KEYS.pendingAction, record);
  } catch (error) {
    // 存储不可用时至少保留当前运行内存态，页面会继续显示未确认提示。
  }
  return record;
}

/**
 * 仅保存“当前一笔结果未确认的写请求”，用于超时/断网/500 后按原 key 核对和重试。
 * 这不是离线业务队列：任一时刻最多一笔，不自动排队、不批量上传。
 * 隐藏只设置 hidden 标记并保留原 UUID/正文/账号/上下文/时间，不得删除记录。
 */
function savePendingAction(action) {
  if (!isValidRecord(action)) return null;
  const stored = Object.assign({}, action);
  if (stored.hidden !== true) {
    delete stored.hidden;
    delete stored.hiddenAt;
  }
  return persist(stored);
}

/** 返回唯一待确认记录（含已隐藏）；隐藏记录仍会阻止新的写请求。 */
function getPendingAction() {
  const stored = readStored();
  if (stored) {
    memoryPending = stored;
    return stored;
  }
  return isValidRecord(memoryPending) ? memoryPending : null;
}

function hidePendingAction(actorUsername) {
  const current = getPendingAction();
  if (!current) return null;
  if (!actorMatches(current, actorUsername)) return null;
  if (current.hidden === true) return current;
  return persist(Object.assign({}, current, { hidden: true, hiddenAt: new Date().toISOString() }));
}

function reopenPendingAction(actorUsername) {
  const current = getPendingAction();
  if (!current) return null;
  if (!actorMatches(current, actorUsername)) return null;
  if (current.hidden !== true) return current;
  const next = Object.assign({}, current);
  delete next.hidden;
  delete next.hiddenAt;
  return persist(next);
}

function isPendingHidden(action) {
  return Boolean(action && action.hidden === true);
}

/**
 * 仅用于服务端已核对为已解决/明确终态后的清理（或测试夹具重置）。
 * 传入账号时必须是原账号；其他账号调用无效且记录保持原样。
 */
function clearPendingAction(actorUsername) {
  const current = getPendingAction();
  if (current && arguments.length > 0 && !actorMatches(current, actorUsername)) return false;
  memoryPending = null;
  try {
    wx.removeStorageSync(STORAGE_KEYS.pendingAction);
  } catch (error) {
    // 忽略本机清理失败；上层以内存态为准。
  }
  return true;
}

module.exports = {
  savePendingAction,
  getPendingAction,
  hidePendingAction,
  reopenPendingAction,
  isPendingHidden,
  clearPendingAction,
  actorMatches,
};
