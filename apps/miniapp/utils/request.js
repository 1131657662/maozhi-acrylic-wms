const { getConfiguredApiBase } = require('../config');
const { REQUEST } = require('./constants');
const { createAppError, isOutcomeUnknown } = require('./errors');
const { getToken, clearSession } = require('./session');

const inflight = new Map();
let unauthorizedHandler = null;
let lastDefaultRedirectAt = 0;
let requestSequence = 0;

function setUnauthorizedHandler(handler) {
  unauthorizedHandler = typeof handler === 'function' ? handler : null;
}

function defaultUnauthorizedRedirect() {
  const now = Date.now();
  if (now - lastDefaultRedirectAt < 1000) return;
  lastDefaultRedirectAt = now;
  if (typeof wx !== 'undefined' && typeof wx.reLaunch === 'function') {
    wx.reLaunch({ url: '/pages/login/index?reason=expired' });
  }
}

/**
 * 统一请求层：Bearer、15 秒超时常量、非 2xx/业务错误码、401 清会话 + 重新登录回调、
 * Idempotency-Key、taskKey 取消前序请求与请求序号；错误对象始终带 code/status。
 */
function request(path, options = {}) {
  const method = String(options.method || 'GET').toUpperCase();
  const taskKey = options.taskKey || '';
  if (taskKey) {
    const previous = inflight.get(taskKey);
    if (previous && typeof previous.abort === 'function') previous.abort();
  }
  const timeoutMs = typeof options.timeoutMs === 'number' ? options.timeoutMs : REQUEST.timeoutMs;
  const requestId = ++requestSequence;
  let settled = false;
  let task = null;
  let timer = null;
  let entry = null;

  const promise = new Promise((resolve, reject) => {
    const finish = (fn, value) => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      if (taskKey && inflight.get(taskKey) === entry) inflight.delete(taskKey);
      fn(value);
    };
    const entryAbort = () => {
      if (settled) return;
      finish(reject, createAppError('REQUEST_CANCELLED', '请求已取消', { cancelled: true, requestId }));
      if (task && typeof task.abort === 'function') {
        try {
          task.abort();
        } catch (error) {
          // 底层取消异常不影响已确定的取消结果。
        }
      }
    };
    entry = { abort: entryAbort, requestId };
    if (taskKey) inflight.set(taskKey, entry);

    if (typeof wx === 'undefined' || typeof wx.request !== 'function') {
      finish(reject, createAppError('REQUEST_BLOCKED', '当前环境无法发起请求，请稍后重试', { requestId }));
      return;
    }

    // 环境配置在发起前解析：正式/体验环境缺地址或地址非法时明确失败，绝不回落到本机地址。
    let apiBase = '';
    try {
      apiBase = getConfiguredApiBase();
    } catch (configError) {
      finish(
        reject,
        createAppError(
          (configError && configError.code) || 'API_BASE_NOT_CONFIGURED',
          (configError && configError.message) || '当前环境尚未配置服务地址，请联系管理员',
          {
            configError: true,
            envVersion: configError && configError.envVersion,
            requestId,
            outcomeUnknown: false,
          },
        ),
      );
      return;
    }

    const headers = Object.assign({ 'Content-Type': 'application/json' }, options.headers || {});
    if (options.idempotencyKey) headers['Idempotency-Key'] = String(options.idempotencyKey);
    const token = getToken();
    if (options.auth !== false && token) headers.Authorization = `Bearer ${token}`;

    const abortUnderlying = () => {
      if (task && typeof task.abort === 'function') {
        try {
          task.abort();
        } catch (error) {
          // 底层取消失败不改写已确定的超时/取消结果。
        }
      }
    };

    const handleSuccess = (response) => {
      const status = Number(response && response.statusCode) || 0;
      const body = response && response.data;
      if (status === 401) {
        if (timer) {
          clearTimeout(timer);
          timer = null;
        }
        clearSession();
        const bodyCode = body && typeof body.code === 'string' && body.code ? body.code : 'UNAUTHORIZED';
        const bodyMessage =
          (body && typeof body.message === 'string' && body.message) || '登录已过期，请重新登录';
        const baseError = createAppError(bodyCode, bodyMessage, {
          status: 401,
          traceId: body && body.traceId,
          requestId,
        });
        if (options.skipRelogin || options.skipAuthRedirect || !unauthorizedHandler) {
          if (!options.skipAuthRedirect && path !== '/auth/login') defaultUnauthorizedRedirect();
          finish(reject, baseError);
          return;
        }
        let outcome;
        try {
          outcome = unauthorizedHandler({ path, method, options });
        } catch (handlerError) {
          outcome = null;
        }
        Promise.resolve(outcome)
          .then((result) => {
            if (result && result.reloggedIn) {
              finish(
                reject,
                createAppError('UNAUTHORIZED', '登录已刷新，请重试当前操作', {
                  status: 401,
                  reloggedIn: true,
                  traceId: body && body.traceId,
                  requestId,
                }),
              );
            } else {
              finish(reject, baseError);
            }
          })
          .catch(() => finish(reject, baseError));
        return;
      }
      if (status >= 200 && status < 300 && body && body.code === 'OK') {
        finish(resolve, body.data);
        return;
      }
      const code =
        (body && typeof body.code === 'string' && body.code) ||
        (status === 403 ? 'FORBIDDEN' : 'HTTP_ERROR');
      const fallback =
        status >= 500 ? '服务暂时不可用，结果未确认，请稍后核对重试' : '服务返回异常，请稍后重试';
      const message = (body && typeof body.message === 'string' && body.message) || fallback;
      const error = createAppError(code, message, {
        status,
        traceId: body && body.traceId,
        details: body && body.data,
        requestId,
        outcomeUnknown: isOutcomeUnknown({ code, status }),
      });
      finish(reject, error);
    };

    const handleFail = (err) => {
      const errMsg = String((err && err.errMsg) || '');
      const timeout = /timeout|超时/i.test(errMsg);
      finish(
        reject,
        createAppError(
          timeout ? 'TIMEOUT' : 'NETWORK_ERROR',
          timeout ? '请求超时，结果未确认，请先核对本趟记录' : '网络连接失败，结果未确认，请检查网络后重试',
          { network: !timeout, timeout, outcomeUnknown: true, requestId, rawMessage: errMsg },
        ),
      );
    };

    timer = setTimeout(() => {
      if (settled) return;
      finish(
        reject,
        createAppError('TIMEOUT', '请求超时，结果未确认，请先核对本趟记录', {
          timeout: true,
          outcomeUnknown: true,
          requestId,
        }),
      );
      abortUnderlying();
    }, timeoutMs);

    try {
      task = wx.request({
        url: apiBase + path,
        method,
        data: options.data,
        timeout: timeoutMs,
        header: headers,
        success: handleSuccess,
        fail: handleFail,
      });
    } catch (error) {
      finish(reject, createAppError('NETWORK_ERROR', '网络请求失败，请稍后重试', { network: true, requestId }));
    }
  });
  promise.abort = () => {
    if (entry && typeof entry.abort === 'function') entry.abort();
  };
  promise.requestId = requestId;
  return promise;
}

module.exports = { request, setUnauthorizedHandler };
