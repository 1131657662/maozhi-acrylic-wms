const auth = require('../../utils/auth');
const { getToken } = require('../../utils/session');
const { errorText, isCancelled } = require('../../utils/errors');
const { eventValue } = require('../../utils/events');
const { showPasswordNotice } = require('../../utils/auth-notice');

Page({
  data: {
    phase: 'loading',
    error: '',
    username: '',
    password: '',
    bindLoading: false,
    devUsername: '',
    devPassword: '',
    devLoading: false,
    showDev: false,
  },

  onLoad(options) {
    if (getToken()) {
      wx.reLaunch({ url: '/pages/outbound/index' });
      return;
    }
    if (options && options.reason === 'logout') {
      // 主动退出后不得自动 wx.login，否则已绑定的微信会立即静默登回原账号。
      this.setData({ phase: 'loggedOut', error: '', showDev: false });
      return;
    }
    this.setData({ showDev: Boolean(options && options.reason === 'dev') });
    this.startWechatLogin();
  },

  onShow() {
    if (getToken()) wx.reLaunch({ url: '/pages/outbound/index' });
  },

  async startWechatLogin() {
    if (this._wechatStarting) return;
    this._wechatStarting = true;
    this.setData({ phase: 'loading', error: '' });
    try {
      await auth.loginWithWechat();
      wx.reLaunch({ url: '/pages/outbound/index' });
    } catch (error) {
      if (isCancelled(error)) return;
      if (error && error.code === 'MINIAPP_BIND_REQUIRED') {
        this.setData({ phase: 'bind', error: errorText(error) });
      } else {
        this.setData({ phase: 'error', error: errorText(error) });
      }
    } finally {
      this._wechatStarting = false;
    }
  },

  retry() {
    this.startWechatLogin();
  },

  usernameChanged(event) {
    this.setData({ username: String(eventValue(event) || '') });
  },

  passwordChanged(event) {
    this.setData({ password: String(eventValue(event) || '') });
  },

  async submitBind() {
    if (this.data.bindLoading) return;
    const username = String(this.data.username || '').trim();
    const password = String(this.data.password || '');
    if (!username || !password) {
      this.setData({ error: '请输入用户名和密码完成首次绑定' });
      return;
    }
    this.setData({ bindLoading: true, error: '' });
    try {
      const result = await auth.bindWithWechat(username, password);
      this.setData({ password: '', bindLoading: false });
      await showPasswordNotice(result);
      wx.reLaunch({ url: '/pages/outbound/index' });
    } catch (error) {
      this.setData({ bindLoading: false, error: errorText(error) });
    }
  },

  toggleDev() {
    this.setData({ showDev: !this.data.showDev });
  },

  devUsernameChanged(event) {
    this.setData({ devUsername: String(eventValue(event) || '') });
  },

  devPasswordChanged(event) {
    this.setData({ devPassword: String(eventValue(event) || '') });
  },

  async submitDevLogin() {
    if (this.data.devLoading) return;
    const username = String(this.data.devUsername || '').trim();
    const password = String(this.data.devPassword || '');
    if (!username || !password) {
      this.setData({ error: '请输入本地开发账号和密码' });
      return;
    }
    this.setData({ devLoading: true, error: '' });
    try {
      const result = await auth.compatLogin(username, password);
      this.setData({ devPassword: '', devLoading: false });
      await showPasswordNotice(result);
      wx.reLaunch({ url: '/pages/outbound/index' });
    } catch (error) {
      this.setData({ devLoading: false, error: errorText(error) });
    }
  },
});
