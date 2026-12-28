const { STORAGE_KEYS } = require('./constants');

// 只读会话代际：仅用于进程内派生缓存（如自定义字段定义）随登录/清会话失效；不改变认证语义。
let sessionGeneration = 0;

function getSessionGeneration() {
  return sessionGeneration;
}

function read(key) {
  try {
    return wx.getStorageSync(key);
  } catch (error) {
    return '';
  }
}

function write(key, value) {
  try {
    wx.setStorageSync(key, value);
  } catch (error) {
    // 存储失败不阻断当前内存态；下次请求仍由服务端判定登录态。
  }
}

function remove(key) {
  try {
    wx.removeStorageSync(key);
  } catch (error) {
    // 忽略本机存储清理失败，不吞掉上层业务错误。
  }
}

function getToken() {
  const token = read(STORAGE_KEYS.token);
  return typeof token === 'string' ? token : '';
}

function setSession(token, info) {
  if (typeof token !== 'string' || !token) return;
  write(STORAGE_KEYS.token, token);
  write(STORAGE_KEYS.sessionMeta, {
    username: info && info.username ? info.username : '',
    role: info && info.role ? info.role : '',
    channel: info && info.channel ? info.channel : 'miniapp',
  });
  sessionGeneration += 1;
}

function getSessionMeta() {
  const meta = read(STORAGE_KEYS.sessionMeta);
  return meta && typeof meta === 'object' ? meta : null;
}

function clearSession() {
  remove(STORAGE_KEYS.token);
  remove(STORAGE_KEYS.sessionMeta);
  sessionGeneration += 1;
}

module.exports = { getToken, setSession, getSessionMeta, clearSession, getSessionGeneration };
