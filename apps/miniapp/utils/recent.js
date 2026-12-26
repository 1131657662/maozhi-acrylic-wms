const { STORAGE_KEYS, REQUEST } = require('./constants');

/**
 * 最近查看只在本机保存单据引用（类型 + 内部引用 id + 查看时间），不缓存任何业务单据正文。
 * 兼容旧版本仅保存出库单 { id, viewedAt } 的条目：读取时按出库单引用处理。
 */
const RECENT_TYPES = { OUTBOUND: 'outbound', INBOUND: 'inbound' };
const DEFAULT_TYPE = RECENT_TYPES.OUTBOUND;
const MAX_ID_LENGTH = 128;

function isValidType(value) {
  return value === RECENT_TYPES.OUTBOUND || value === RECENT_TYPES.INBOUND;
}

function normalizeId(value) {
  if (typeof value !== 'string') return '';
  let id = value.trim();
  if (!id || id.length > MAX_ID_LENGTH) return '';
  if (/[\u0000-\u001f\u007f]/.test(id)) return '';
  return id;
}

function normalizeEntry(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const id = normalizeId(raw.id);
  if (!id) return null;
  let type = DEFAULT_TYPE;
  if (raw.type !== undefined && raw.type !== null && raw.type !== '') {
    if (!isValidType(raw.type)) return null;
    type = raw.type;
  }
  let viewedAt = '';
  if (typeof raw.viewedAt === 'string' && raw.viewedAt && !Number.isNaN(Date.parse(raw.viewedAt))) {
    viewedAt = raw.viewedAt;
  }
  // 只投影引用字段，忽略/丢弃任何混入的正文或未知字段。
  return { type, id, viewedAt };
}

function recentKey(type, id) {
  return `${type}:${id}`;
}

function resolveRef(typeOrRef, maybeId) {
  let type = DEFAULT_TYPE;
  let rawId = typeOrRef;
  if (typeOrRef && typeof typeOrRef === 'object' && !Array.isArray(typeOrRef)) {
    type = typeOrRef.type === undefined || typeOrRef.type === null || typeOrRef.type === '' ? DEFAULT_TYPE : typeOrRef.type;
    rawId = typeOrRef.id;
  } else if (maybeId !== undefined) {
    type = typeOrRef === undefined || typeOrRef === null || typeOrRef === '' ? DEFAULT_TYPE : typeOrRef;
    rawId = maybeId;
  }
  if (!isValidType(type)) return null;
  const id = normalizeId(rawId);
  if (!id) return null;
  return { type, id };
}

function limit() {
  return Math.max(1, Number(REQUEST.recentLimit) || 8);
}

/** 读取本机引用：最新在前、同类型同 id 去重、最多 8 条；损坏/不可读时安全回退为空列表，不抛错。 */
function readRecent() {
  try {
    const raw = wx.getStorageSync(STORAGE_KEYS.recentOrders);
    if (!Array.isArray(raw)) return [];
    const seen = new Set();
    const list = [];
    for (const item of raw) {
      const entry = normalizeEntry(item);
      if (!entry) continue;
      const key = recentKey(entry.type, entry.id);
      if (seen.has(key)) continue;
      seen.add(key);
      list.push(entry);
      if (list.length >= limit()) break;
    }
    return list;
  } catch (error) {
    return [];
  }
}

function writeRecent(list) {
  const seen = new Set();
  const trimmed = [];
  (Array.isArray(list) ? list : []).forEach((item) => {
    const entry = normalizeEntry(item);
    if (!entry || trimmed.length >= limit()) return;
    const key = recentKey(entry.type, entry.id);
    if (seen.has(key)) return;
    seen.add(key);
    trimmed.push(entry);
  });
  try {
    wx.setStorageSync(STORAGE_KEYS.recentOrders, trimmed);
  } catch (error) {
    // 本机存储失败不影响当前页面。
  }
  return trimmed;
}

/**
 * 记录一次查看。支持：
 * - recordRecent('inbound', id) / recordRecent('outbound', id)
 * - recordRecent({ type: 'inbound', id })
 * - recordRecent(id)（旧调用，按出库单处理）
 */
function recordRecent(typeOrRef, maybeId) {
  const ref = resolveRef(typeOrRef, maybeId);
  if (!ref) return readRecent();
  const next = [{ type: ref.type, id: ref.id, viewedAt: new Date().toISOString() }].concat(
    readRecent().filter((entry) => !(entry.type === ref.type && entry.id === ref.id)),
  );
  return writeRecent(next);
}

/** 移除引用；签名同 recordRecent，兼容旧 removeRecent(orderId)。 */
function removeRecent(typeOrRef, maybeId) {
  const ref = resolveRef(typeOrRef, maybeId);
  if (!ref) return readRecent();
  return writeRecent(readRecent().filter((entry) => !(entry.type === ref.type && entry.id === ref.id)));
}

/** 清空全部最近查看引用（仅本机）。 */
function clearRecent() {
  try {
    wx.setStorageSync(STORAGE_KEYS.recentOrders, []);
  } catch (error) {
    // 本机存储失败时按空列表返回，不影响页面。
  }
  return [];
}

module.exports = {
  RECENT_TYPES,
  RECENT_LIMIT: REQUEST.recentLimit,
  recentKey,
  readRecent,
  recordRecent,
  removeRecent,
  clearRecent,
};
