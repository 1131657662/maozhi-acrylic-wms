function installWx(options = {}) {
  const store = new Map(Object.entries(options.storage || {}));
  const calls = [];
  const codeQueue = Array.isArray(options.codes) ? options.codes.slice() : [];
  // 受控测试环境：旧用例默认在 develop 下运行（与本地开发/模拟器一致）；
  // 可用 envVersion 指定 develop/trial/release/未知值，或用 omitAccountInfoSync 模拟 API 缺失，
  // 或用 accountInfoSync 函数模拟异常。生产代码自身不提供任何默认环境（缺失即 fail-closed release）。
  const envVersion = options.envVersion === undefined ? 'develop' : options.envVersion;
  const wx = {
    getStorageSync(key) {
      return store.has(key) ? store.get(key) : '';
    },
    setStorageSync(key, value) {
      store.set(key, value);
    },
    removeStorageSync(key) {
      store.delete(key);
    },
    reLaunch(opts) {
      calls.push({ kind: 'reLaunch', opts });
    },
    showToast(opts) {
      calls.push({ kind: 'toast', opts });
    },
    showModal(opts) {
      calls.push({ kind: 'modal', opts });
    },
    request(opts) {
      const call = { kind: 'request', opts };
      calls.push(call);
      if (typeof options.onRequest === 'function') return options.onRequest(opts, calls);
      return { abort() {} };
    },
    login(opts) {
      calls.push({ kind: 'login', opts });
      if (typeof options.onLogin === 'function') return options.onLogin(opts, calls);
      const code = codeQueue.length ? codeQueue.shift() : 'wx-code-1';
      opts.success({ code });
      return undefined;
    },
    scanCode(opts) {
      calls.push({ kind: 'scanCode', opts });
      if (typeof options.onScan === 'function') return options.onScan(opts, calls);
      return undefined;
    },
  };
  if (!options.omitAccountInfoSync) {
    wx.getAccountInfoSync = () => {
      calls.push({ kind: 'getAccountInfoSync' });
      if (typeof options.accountInfoSync === 'function') return options.accountInfoSync();
      if (options.accountInfoSync !== undefined) return options.accountInfoSync;
      return { miniProgram: { envVersion } };
    };
  }
  global.wx = wx;
  return { wx, store, calls };
}

function okResponse(data) {
  return { statusCode: 200, data: { code: 'OK', message: 'OK', data } };
}

function errorResponse(statusCode, code, message, extra) {
  return {
    statusCode,
    data: Object.assign({ code, message: message || code }, extra || {}),
  };
}

function queueResponder(specs) {
  let index = 0;
  const state = { index: () => index, specs };
  state.responder = (options) => {
    const spec = specs[index];
    index += 1;
    if (!spec) {
      throw new Error(`未预期的请求 #${index}: ${options.method} ${options.url}`);
    }
    const task = {
      aborted: false,
      abort() {
        this.aborted = true;
        if (spec.onAbort) spec.onAbort();
      },
    };
    if (typeof spec === 'function') spec(options, index - 1, task);
    else if (spec.throw) throw new Error(spec.throw);
    else if (spec.fail) options.fail({ errMsg: spec.fail });
    else if (spec.response) options.success(spec.response);
    else if (spec.noResponse) {
      // 模拟悬挂请求，由 request.js 超时定时器收敛。
    }
    return task;
  };
  return state;
}

function requests(calls) {
  return calls.filter((call) => call.kind === 'request');
}

function resetRequestModule() {
  delete require.cache[require.resolve('../utils/request')];
  return require('../utils/request');
}

module.exports = {
  installWx,
  okResponse,
  errorResponse,
  queueResponder,
  requests,
  resetRequestModule,
};
