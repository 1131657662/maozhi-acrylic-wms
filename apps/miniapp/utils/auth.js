const api = require('./api');
const { createAppError, isUnauthorized } = require('./errors');
const { clearSession, setSession } = require('./session');
const { getDevAccess } = require('./dev-access');

let reloginPromise = null;
let lastRedirectAt = 0;

function redirectToLogin(reason) {
  const now = Date.now();
  if (now - lastRedirectAt < 800) return;
  lastRedirectAt = now;
  if (typeof wx.reLaunch === 'function') {
    wx.reLaunch({ url: `/pages/login/index?reason=${encodeURIComponent(reason || 'expired')}` });
  }
}

/** wx.login 只获取一次性 code；不读取昵称/头像/手机号，不保存 code。 */
function getWechatCode() {
  return new Promise((resolve, reject) => {
    if (typeof wx === 'undefined' || typeof wx.login !== 'function') {
      reject(
        createAppError(
          'WECHAT_LOGIN_UNAVAILABLE',
          '当前环境不支持微信登录，请在微信小程序中使用',
        ),
      );
      return;
    }
    try {
      wx.login({
        timeout: 10000,
        success(result) {
          if (result && typeof result.code === 'string' && result.code) resolve(result.code);
          else reject(createAppError('WECHAT_CODE_EMPTY', '未获取到微信登录凭证，请重试'));
        },
        fail() {
          reject(createAppError('WECHAT_LOGIN_FAILED', '获取微信登录凭证失败，请检查网络后重试'));
        },
      });
    } catch (error) {
      reject(createAppError('WECHAT_LOGIN_FAILED', '获取微信登录凭证失败，请检查网络后重试'));
    }
  });
}

function ensureToken(result) {
  if (!result || typeof result.token !== 'string' || !result.token) {
    throw createAppError('INVALID_RESPONSE', '登录响应缺少会话，请联系管理员');
  }
  setSession(result.token, result);
  return result;
}

/**
 * P12-4：wx.login → POST /miniapp/login。
 * MINIAPP_BIND_REQUIRED 原样抛给登录页展示首次绑定；WECHAT_CODE_INVALID 必须重新 wx.login 取新 code。
 */
async function loginWithWechat() {
  let lastError = null;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const code = await getWechatCode();
    try {
      return ensureToken(await api.loginWithCode(code));
    } catch (error) {
      lastError = error;
      if (error && error.code === 'WECHAT_CODE_INVALID' && attempt === 0) continue;
      throw error;
    }
  }
  throw lastError || createAppError('WECHAT_CODE_INVALID', '微信登录凭证无效或已过期，请重新打开小程序');
}

/** 首次绑定：每次尝试都重新 wx.login 取新 code；密码只在本次内保存，不落本机存储。 */
async function bindWithWechat(username, password) {
  let lastError = null;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const code = await getWechatCode();
    try {
      return ensureToken(await api.bindWechat(code, username, password));
    } catch (error) {
      lastError = error;
      if (error && error.code === 'WECHAT_CODE_INVALID' && attempt === 0) continue;
      throw error;
    }
  }
  throw lastError || createAppError('WECHAT_CODE_INVALID', '微信登录凭证无效或已过期，请重试');
}

/**
 * 本地开发兼容登录：仅 develop 且显式开启开发验证能力时可受控调用；
 * 非 develop 一律拒绝且不发出请求；不代表 P12-4 微信绑定完成。
 */
async function compatLogin(username, password) {
  const access = getDevAccess();
  if (!access.available) {
    throw createAppError('DEV_LOGIN_UNAVAILABLE', '当前环境不支持该登录方式，请使用微信登录', {
      devAvailable: false,
      reason: access.reason,
    });
  }
  return ensureToken(await api.compatLogin(username, password));
}

function handleUnauthorized() {
  if (reloginPromise) return reloginPromise;
  reloginPromise = (async () => {
    try {
      await loginWithWechat();
      return { reloggedIn: true };
    } catch (error) {
      clearSession();
      redirectToLogin(error && error.code === 'MINIAPP_BIND_REQUIRED' ? 'bind' : 'expired');
      return { reloggedIn: false, code: error && error.code };
    }
  })().finally(() => {
    reloginPromise = null;
  });
  return reloginPromise;
}

/** 读取当前账号/角色/显示名/绑定状态；只认服务端 /miniapp/me，不在端侧猜测绑定。 */
async function getMe() {
  const me = await api.getMiniappMe();
  if (!me || typeof me.username !== 'string' || !me.username) {
    throw createAppError('INVALID_RESPONSE', '账号信息响应格式异常，请稍后重试');
  }
  return me;
}

/** 退出只撤销当前登录会话，不解除微信绑定。 */
async function logout() {
  try {
    await api.logout();
  } catch (error) {
    if (!isUnauthorized(error)) throw error;
  }
  clearSession();
  return { ended: true };
}

/** 解绑只撤销当前账号的微信绑定与小程序会话，不影响 Web/PDA；界面必须二次确认。 */
async function unbind() {
  try {
    await api.unbindWechat();
  } catch (error) {
    if (!isUnauthorized(error)) throw error;
  }
  clearSession();
  return { unbound: true };
}

module.exports = {
  getWechatCode,
  loginWithWechat,
  bindWithWechat,
  compatLogin,
  handleUnauthorized,
  getMe,
  logout,
  unbind,
  redirectToLogin,
};
