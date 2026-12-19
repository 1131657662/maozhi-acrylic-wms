const { STORAGE_KEYS } = require('./constants');

let memoryPending = null;

/**
 * 仅保存“当前一笔结果未确认的写请求”，用于超时/断网/500 后按原 key 核对和重试。
 * 这不是离线业务队列：任一时刻最多一笔，不自动排队、不批量上传。
 */
function savePendingAction(action) {
  if (!action || !action.type || !action.idempotencyKey) return null;
  memoryPending = action;
  try {
    wx.setStorageSync(STORAGE_KEYS.pendingAction, action);
  } catch (error) {
    // 存储不可用时至少保留当前运行内存态，页面会继续显示未确认提示。
  }
  return action;
}

function getPendingAction() {
  try {
    const stored = wx.getStorageSync(STORAGE_KEYS.pendingAction);
    if (stored && typeof stored === 'object' && stored.type && stored.idempotencyKey) return stored;
    if (memoryPending) return memoryPending;
    return null;
  } catch (error) {
    return memoryPending;
  }
}

function clearPendingAction() {
  memoryPending = null;
  try {
    wx.removeStorageSync(STORAGE_KEYS.pendingAction);
  } catch (error) {
    // 忽略本机清理失败；上层以内存态为准。
  }
}

module.exports = { savePendingAction, getPendingAction, clearPendingAction };
