const { STORAGE_KEYS, REQUEST } = require('./constants');

/** 最近查看只在本机保存订单引用（内部引用 id + 查看时间），不缓存业务单据内容。 */
function readRecent() {
  try {
    const raw = wx.getStorageSync(STORAGE_KEYS.recentOrders);
    if (!Array.isArray(raw)) return [];
    return raw
      .filter((entry) => entry && typeof entry.id === 'string' && entry.id)
      .map((entry) => ({ id: entry.id, viewedAt: typeof entry.viewedAt === 'string' ? entry.viewedAt : '' }))
      .slice(0, REQUEST.recentLimit);
  } catch (error) {
    return [];
  }
}

function writeRecent(list) {
  const trimmed = list.slice(0, REQUEST.recentLimit);
  try {
    wx.setStorageSync(STORAGE_KEYS.recentOrders, trimmed);
  } catch (error) {
    // 本机存储失败不影响当前页面。
  }
  return trimmed;
}

function recordRecent(orderId) {
  if (typeof orderId !== 'string' || !orderId) return readRecent();
  const next = [{ id: orderId, viewedAt: new Date().toISOString() }].concat(
    readRecent().filter((entry) => entry.id !== orderId),
  );
  return writeRecent(next);
}

function removeRecent(orderId) {
  return writeRecent(readRecent().filter((entry) => entry.id !== orderId));
}

module.exports = { readRecent, recordRecent, removeRecent };
