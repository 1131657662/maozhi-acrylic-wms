const request = require('./utils/request');
const auth = require('./utils/auth');

App({
  onLaunch() {
    // 401 统一清本地会话并尝试 P12-4 wx.login 重新登录；失败则由 auth 模块引导回登录/绑定页。
    request.setUnauthorizedHandler(() => auth.handleUnauthorized());
  },
  globalData: {},
});
